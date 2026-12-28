import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { SentidoPaso } from '@prisma/client';
import {
  sentidoDesdePuerta,
  type AsistenciaSink,
  type EventoParaProyectar,
} from '../hikvision/asistencia-sink';
import { PrismaService } from '../prisma/prisma.service';
import { zonaEscolar } from './dominio/zona-escolar';
import { clasificarPasoObservado } from './jornada.dominio';
import { JornadaService } from './jornada.service';
import { NotificacionesService } from './notificaciones.service';
import type { DictamenOrquestacion } from './dominio/orquestacion';
import { OrquestacionService, sinReglas } from './orquestacion/orquestacion.service';

/**
 * Proyecta un EventoAcceso recién creado a AsistenciaMarcaje + aviso a tutores.
 * Idempotente por eventoAccesoId (único). Fail-open en notificaciones.
 *
 * Aquí es donde el motor de acceso entra en producción. Esta clase ya NO
 * decide por su cuenta cómo cuenta un paso: arma el contexto con lo que la
 * base sabe del alumno y de la jornada de su nivel, y el veredicto lo emite
 * `evaluarAccesoEscolar` a través de `clasificarPasoObservado`. La misma
 * función clasifica el pasado en `JornadaService.reclasificar`, así que las
 * dos rutas no pueden divergir.
 *
 * Lo que NO cambia: el marcaje se crea siempre que el evento sea de un
 * alumno. Un veredicto NINGUNA no borra la fila — el paso ocurrió y la
 * bitácora no debe mentir; solo dice que no cuenta como asistencia.
 *
 * ORQUESTACION — encima del veredicto del motor corren las reglas que el
 * plantel configuró (`dominio/orquestacion.ts`): pueden relajar un retardo
 * (tolerancia, permiso), apagar el aviso a la familia y levantar alertas de
 * puerta. Nunca endurecen la puntualidad ni cierran una salida, y si la tabla
 * de reglas falla el paso se proyecta igual que antes (falla abierta). Los
 * pasos de docentes y personal no hacen asistencia, pero sí pasan por las
 * reglas: «personal fuera de horario» es una alerta, no un marcaje.
 */
@Injectable()
export class AsistenciaProyeccionService implements AsistenciaSink {
  private readonly logger = new Logger(AsistenciaProyeccionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificaciones: NotificacionesService,
    private readonly jornada: JornadaService,
    @Optional() private readonly orquestacion?: OrquestacionService,
  ) {}

  async proyectarEventoCreado(evento: EventoParaProyectar): Promise<boolean> {
    if (!evento.personaId) return false;

    const persona = await this.prisma.persona.findUnique({
      where: { id: evento.personaId },
      include: {
        alumno: { include: { tutores: { include: { tutor: true } } } },
      },
    });
    if (!persona) return false;
    if (persona.tipo !== 'ALUMNO' || !persona.alumno) {
      await this.orquestarPersonal(evento, persona);
      return false;
    }

    const ya = await this.prisma.asistenciaMarcaje.findUnique({
      where: { eventoAccesoId: evento.id },
    });
    if (ya) return false;

    const sentido = await this.resolverSentido(evento.puertaId);
    const jornada = await this.jornada.paraNivel(persona.tenantId, persona.alumno.nivel);

    const clasificacion = clasificarPasoObservado({
      alumnoActivo: persona.alumno.activo,
      nivel: persona.alumno.nivel,
      credencialAlterna: persona.alumno.credencialAlterna,
      sentido,
      exitoso: evento.exitoso,
      ocurrioEn: evento.ocurrioEn,
      zona: zonaEscolar(),
      jornada,
      antiPassbackMin: jornada.antiPassbackMin,
      minutosDesdeUltimoPasoMismoSentido: await this.minutosDesdeUltimoPaso(
        persona.alumno.id,
        sentido,
        evento.ocurrioEn,
        jornada.antiPassbackMin,
      ),
    });

    const dictamen = await this.dictaminar({
      tenantId: persona.tenantId,
      personaId: persona.id,
      tipoPersona: 'ALUMNO',
      nivel: persona.alumno.nivel,
      grupoId: persona.alumno.grupoId ?? null,
      puertaId: evento.puertaId,
      sentido,
      ocurrioEn: evento.ocurrioEn,
      clasificacionBase: clasificacion,
      entradaHasta: jornada.entradaHasta,
    });

    let marcaje;
    try {
      marcaje = await this.prisma.asistenciaMarcaje.create({
        data: {
          tenantId: persona.tenantId,
          alumnoId: persona.alumno.id,
          eventoAccesoId: evento.id,
          ocurrioEn: evento.ocurrioEn,
          exitoso: evento.exitoso,
          sentido,
          clasificacion: dictamen.clasificacion ?? clasificacion,
        },
      });
    } catch (err) {
      // Carrera polling+reentrega: el findUnique de arriba no basta. El índice
      // único en eventoAccesoId es la idempotencia de verdad.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        return false;
      }
      throw err;
    }

    await this.registrarAlertas(persona.tenantId, dictamen, evento, persona);

    // El lector no lo dejó pasar: decirle a la familia «ya está en la escuela» sería mentirle.
    if (!evento.exitoso) return true;

    try {
      await this.notificaciones.descartarNoLlego(persona.tenantId, persona.alumno.id, marcaje.ocurrioEn);
    } catch (err) {
      this.logger.warn(`No se pudo retirar el «no llegó» pendiente: ${String(err)}`);
    }

    if (!dictamen.avisarTutor) return true;
    try {
      await this.notificaciones.avisarAcceso({
        tenantId: persona.tenantId,
        nombreAlumno: persona.nombre,
        ocurrioEn: marcaje.ocurrioEn,
        sentido: marcaje.sentido,
        relaciones: persona.alumno.tutores,
        alumnoId: persona.alumno.id,
      });
    } catch (err) {
      this.logger.warn(`Aviso de acceso omitido (marcaje ya quedó): ${String(err)}`);
    }
    return true;
  }

  /** El dictamen de las reglas, o el del motor solo si no hay orquestación. */
  private async dictaminar(
    p: Parameters<OrquestacionService['dictaminar']>[0],
  ): Promise<DictamenOrquestacion> {
    if (!this.orquestacion) return sinReglas(p);
    return this.orquestacion.dictaminar(p);
  }

  private async registrarAlertas(
    tenantId: string,
    dictamen: DictamenOrquestacion,
    evento: EventoParaProyectar,
    persona: { id: string; nombre: string },
  ): Promise<void> {
    if (!this.orquestacion || dictamen.alertas.length === 0) return;
    const puerta = evento.puertaId
      ? await this.prisma.puerta.findUnique({ where: { id: evento.puertaId }, select: { nombre: true } })
      : null;
    await this.orquestacion.registrarAlertas(tenantId, dictamen, {
      eventoAccesoId: evento.id,
      personaId: persona.id,
      personaNombre: persona.nombre,
      puertaNombre: puerta?.nombre ?? null,
      ocurrioEn: evento.ocurrioEn,
    });
  }

  /**
   * Docentes y personal: sin asistencia, solo reglas. Un intento fallido no
   * cuenta (el lector no dejó pasar a nadie) y nada de esto puede tumbar el
   * sondeo: cualquier falla se registra y se sigue.
   */
  private async orquestarPersonal(
    evento: EventoParaProyectar,
    persona: { id: string; tenantId: string; nombre: string; tipo: string },
  ): Promise<void> {
    if (!this.orquestacion || !evento.exitoso) return;
    if (persona.tipo !== 'DOCENTE' && persona.tipo !== 'STAFF') return;
    try {
      const sentido = await this.resolverSentido(evento.puertaId);
      const dictamen = await this.orquestacion.dictaminar({
        tenantId: persona.tenantId,
        personaId: persona.id,
        tipoPersona: persona.tipo,
        nivel: null,
        grupoId: null,
        puertaId: evento.puertaId,
        sentido,
        ocurrioEn: evento.ocurrioEn,
        clasificacionBase: null,
        entradaHasta: null,
      });
      await this.registrarAlertas(persona.tenantId, dictamen, evento, persona);
    } catch (err) {
      this.logger.warn(`Reglas de personal omitidas: ${String(err)}`);
    }
  }

  /**
   * Minutos desde el paso anterior del mismo alumno en el mismo sentido.
   *
   * Solo se consulta si la escuela encendió el anti-passback lógico: con la
   * ventana en 0 —el valor de fábrica— esta consulta no se hace, y proyectar
   * una tanda de 500 eventos sigue costando lo mismo que antes. El del
   * torniquete no depende de esto: es el que manda, y este es el respaldo
   * para no contar dos veces el mismo paso.
   */
  private async minutosDesdeUltimoPaso(
    alumnoId: string,
    sentido: SentidoPaso,
    ocurrioEn: Date,
    antiPassbackMin: number,
  ): Promise<number | null> {
    if (antiPassbackMin <= 0) return null;
    const previo = await this.prisma.asistenciaMarcaje.findFirst({
      where: { alumnoId, sentido, ocurrioEn: { lt: ocurrioEn } },
      orderBy: { ocurrioEn: 'desc' },
      select: { ocurrioEn: true },
    });
    if (!previo) return null;
    return Math.floor((ocurrioEn.getTime() - previo.ocurrioEn.getTime()) / 60_000);
  }

  private async resolverSentido(puertaId: string | null): Promise<SentidoPaso> {
    if (!puertaId) return 'DESCONOCIDO';
    const puerta = await this.prisma.puerta.findUnique({
      where: { id: puertaId },
      select: { sentido: true },
    });
    return sentidoDesdePuerta(puerta);
  }
}
