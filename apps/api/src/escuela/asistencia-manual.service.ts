import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { OrigenMarcaje, SentidoPaso } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { DocentesService } from './docentes.service';
import { NotificacionesService } from './notificaciones.service';
import { OrquestacionService } from './orquestacion/orquestacion.service';
import { exigirAlumnosIdsEnAlcance } from './alcance-direccion';
import {
  fechaEnZona,
  hoyEnZona,
  inicioDelDiaEnZona,
  ventanaDelDia,
  zonaEscolar,
} from './dominio/zona-escolar';

// T1-DOCENTE

/** Quién puede marcar a mano. El DOCENTE, solo en sus grupos vigentes. */
const ROLES_PLANTEL_COMPLETO = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

/**
 * Hasta cuántos días atrás se admite un pase de lista.
 *
 * No es una cifra estética. Un pase de lista es «hoy no funcionó el lector y
 * estos veinte niños sí vinieron»; a los dos meses eso ya no es un pase de
 * lista sino una corrección de expediente, que necesita otra conversación
 * (y otro rastro) que este endpoint no da. Se corta pronto y se dice por qué.
 */
const DIAS_ATRAS_MAXIMO = 30;

/** Tope por llamada: un grupo grande, no el plantel entero de una tacada. */
const ALUMNOS_MAXIMO = 200;

export interface MarcajeManualPeticion {
  alumnoIds: string[];
  /** «YYYY-MM-DD» del calendario del plantel. Por omisión, hoy. */
  fecha?: string;
  /** Por omisión ENTRADA: marcar presente es lo que se hace el 99 % de las veces. */
  sentido?: SentidoPaso;
  motivo: string;
}

/**
 * El pase de lista a mano: la única forma de que un maestro registre que un
 * niño vino cuando el torniquete no lo vio.
 *
 * ── Por qué hacía falta ──
 *
 * Hasta hoy el ÚNICO escritor de `AsistenciaMarcaje` en producción era
 * `asistencia-proyeccion.service.ts`, alimentado por eventos del lector. Si el
 * lector moría, el maestro no podía marcar presente a nadie —ni siquiera pedir
 * la reproyección, que es ADMIN/DIRECTOR/OPERADOR— y su única acción posible
 * era avisar a dirección. Entretanto el motor de inasistencia veía veinte
 * alumnos sin un solo paso y el sistema le decía a veinte familias que su hijo
 * no llegó.
 *
 * ── La regla que gobierna este archivo ──
 *
 * > Un marcaje MANUAL **no** cuenta como puntualidad de torniquete. La
 * > asistencia (¿vino?) se cuenta con todos los orígenes; la puntualidad (¿a
 * > qué hora?) **solo con TORNIQUETE**, y el informe dice cuántos dejó fuera.
 * > Nunca se descartan en silencio.
 *
 * El porqué: un paso por el torniquete lo observó una máquina a una hora
 * exacta. Un marcaje manual lo tecleó una persona a la hora que recuerda,
 * muchas veces al final de la jornada. Un informe de puntualidad que los sume
 * miente, y miente **hacia arriba justo los días en que el lector falló** —
 * que son los días en que alguien va a mirarlo.
 *
 * De ahí las dos decisiones concretas de este servicio:
 *
 * 1. `clasificacion` se guarda **`null`**, nunca ENTRADA ni RETARDO. `null` no
 *    es «puntual»: es «nadie ha juzgado este paso», que es exactamente la
 *    verdad. La pantalla de asistencia ya sabe pintarlo como `SIN_CLASIFICAR`.
 * 2. `ocurrioEn` es una **convención declarada**, no una observación (ver
 *    `horaDeConvencion`). Por eso nadie debe medir puntualidad con ella, y por
 *    eso `jornada.service.ts` ya no reclasifica lo que no es TORNIQUETE.
 *
 * ── Idempotencia ──
 *
 * Por alumno, día y sentido: si ya hay un paso —del lector o de otra captura—
 * no se crea un segundo. Pulsar dos veces «Guardar» no duplica nada, y marcar
 * a mano a quien el torniquete ya vio no ensucia su expediente.
 *
 * El esquema no tiene índice único para esto y en esta oleada está congelado,
 * así que la comprobación va dentro de la misma transacción que la escritura.
 * Eso cubre el caso real (recargar y volver a pulsar) pero **no** una carrera
 * exacta entre dos peticiones simultáneas: para eso hace falta
 * `@@unique([alumnoId, dia, sentido])`, que queda anotado y no inventado aquí.
 */
@Injectable()
export class AsistenciaManualService {
  private readonly logger = new Logger(AsistenciaManualService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    @Optional() private readonly notificaciones?: NotificacionesService,
    @Optional() private readonly orquestacion?: OrquestacionService,
  ) {}

  /** Sobrescribible en pruebas: la hora de captura es parte de la respuesta. */
  ahora: () => Date = () => new Date();

  async registrar(tenantId: string, quien: UsuarioActual, peticion: MarcajeManualPeticion) {
    const zona = zonaEscolar();
    const ahora = this.ahora();

    const motivo = (peticion.motivo ?? '').trim();
    if (motivo.length < 3) {
      throw new BadRequestException({
        error: 'MOTIVO_REQUERIDO',
        message:
          'Escribe por qué se marca a mano («lector fuera de servicio», «entró por la puerta de servicio»). Sin motivo, un marcaje manual es indistinguible de un favor.',
      });
    }

    const alumnoIds = [...new Set(peticion.alumnoIds ?? [])].filter((id) => typeof id === 'string' && id.length > 0);
    if (alumnoIds.length === 0) {
      throw new BadRequestException({
        error: 'SIN_ALUMNOS',
        message: 'No mandaste a ningún alumno que marcar.',
      });
    }
    if (alumnoIds.length > ALUMNOS_MAXIMO) {
      throw new BadRequestException({
        error: 'DEMASIADOS_ALUMNOS',
        message: `Máximo ${ALUMNOS_MAXIMO} alumnos por llamada. Un pase de lista es de un grupo, no del plantel.`,
      });
    }

    const fecha = this.exigirFecha(peticion.fecha, zona, ahora);
    const sentido: SentidoPaso = peticion.sentido ?? 'ENTRADA';
    if (sentido !== 'ENTRADA' && sentido !== 'SALIDA') {
      throw new BadRequestException({
        error: 'SENTIDO_INVALIDO',
        message: 'El sentido de un marcaje manual solo puede ser ENTRADA o SALIDA.',
      });
    }

    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, id: { in: alumnoIds } },
      select: {
        id: true,
        activo: true,
        grupoId: true,
        nivel: true,
        persona: { select: { id: true, nombre: true } },
        grupo: { select: { id: true, nombre: true } },
        // Para el aviso a la familia: quién recibe el «entró».
        tutores: { include: { tutor: true } },
      },
    });

    const encontrados = new Set(alumnos.map((a) => a.id));
    const desconocidos = alumnoIds.filter((id) => !encontrados.has(id));
    if (desconocidos.length > 0) {
      throw new NotFoundException({
        error: 'ALUMNO_DESCONOCIDO',
        message: `No están en este colegio: ${desconocidos.join(', ')}.`,
      });
    }

    await this.exigirAlcance(tenantId, quien, alumnos);

    const { inicio, fin } = ventanaDelDia(fecha, zona);
    const ocurrioEn = this.horaDeConvencion(fecha, zona, ahora);

    /* Un alumno dado de baja no se marca presente: el pase de lista cuenta a
       quien está inscrito, y colar una baja infla la asistencia de su grupo. */
    const bajas = alumnos.filter((a) => !a.activo);
    const marcables = alumnos.filter((a) => a.activo);

    const creados: Array<{ id: string; alumnoId: string; alumno: string }> = [];
    const paraAvisar: typeof marcables = [];
    const yaTenianPaso: Array<{
      alumnoId: string;
      alumno: string;
      origen: OrigenMarcaje;
      ocurrioEn: Date;
    }> = [];

    for (const alumno of marcables) {
      // La comprobación y la escritura van juntas: leer fuera de la
      // transacción es lo que convierte «ya lo tenía» en un duplicado.
      const resultado = await this.prisma.$transaction(async (tx) => {
        const previo = await tx.asistenciaMarcaje.findFirst({
          where: {
            tenantId,
            alumnoId: alumno.id,
            sentido,
            ocurrioEn: { gte: inicio, lt: fin },
            // Un paso que el lector descartó (no reconoció la cara) o que falló
            // no prueba que el niño vino: no debe impedir marcarlo a mano.
            // Antes la app y la web lo ofrecían, el maestro lo marcaba y aquí
            // salía «ya tenía paso» sin crear nada (auditoría 02-12-2026).
            exitoso: true,
            OR: [{ clasificacion: null }, { clasificacion: { not: 'NINGUNA' } }],
          },
          select: { id: true, origen: true, ocurrioEn: true },
          orderBy: { ocurrioEn: 'asc' },
        });
        if (previo) return { previo, creado: null };

        const creado = await tx.asistenciaMarcaje.create({
          data: {
            tenantId,
            alumnoId: alumno.id,
            // Sin evento: no hubo paso por ningún lector, y fingir uno sería
            // exactamente la mentira que este servicio evita.
            eventoAccesoId: null,
            ocurrioEn,
            sentido,
            exitoso: true,
            // NUNCA un veredicto de puntualidad. Ver la cabecera.
            clasificacion: null,
            origen: 'MANUAL',
            registradoPorId: quien.id,
            motivo,
          },
          select: { id: true },
        });
        return { previo: null, creado };
      });

      if (resultado.creado) {
        creados.push({
          id: resultado.creado.id,
          alumnoId: alumno.id,
          alumno: alumno.persona.nombre,
        });
        paraAvisar.push(alumno);
      } else if (resultado.previo) {
        yaTenianPaso.push({
          alumnoId: alumno.id,
          alumno: alumno.persona.nombre,
          origen: resultado.previo.origen,
          ocurrioEn: resultado.previo.ocurrioEn,
        });
      }
    }

    // Ya hay constancia de que vinieron: el «no llegó» que siga en la cola no debe salir.
    for (const alumno of paraAvisar) {
      try {
        await this.notificaciones?.descartarNoLlego(tenantId, alumno.id, ocurrioEn);
      } catch (err) {
        this.logger.warn(`No se pudo retirar el «no llegó» pendiente de ${alumno.id}: ${String(err)}`);
      }
    }

    // Solo se avisa de un día en curso: en un día pasado la hora guardada es el mediodía convenido, no una llegada, y
    // decirle a una madre «entró a las 12:00» sería inventar el dato.
    const avisados =
      fecha === hoyEnZona({ zona, ahora })
        ? await this.avisarALasFamilias(tenantId, paraAvisar, sentido, ocurrioEn)
        : 0;

    return {
      fecha,
      zona,
      sentido,
      origen: 'MANUAL' as const,
      motivo,
      registradoPor: { id: quien.id, email: quien.email },
      /** La hora que se guardó, dicha en voz alta para que nadie la lea como observación. */
      ocurrioEn,
      horaEsConvencion: true,
      creados: creados.length,
      marcajes: creados,
      /** A cuántos alumnos se les avisó a su familia (solo el día en curso). */
      familiasAvisadas: avisados,
      /** Idempotencia: quién ya tenía un paso ese día y por eso no se duplicó. */
      yaTenianPaso,
      /** Bajas que venían en la petición y no se marcan. Se dicen, no se tragan. */
      bajasOmitidas: bajas.map((a) => ({ alumnoId: a.id, alumno: a.persona.nombre })),
      advertencia:
        'Un marcaje MANUAL cuenta como asistencia (vino) pero NO como puntualidad de torniquete (a qué hora). Los informes de puntualidad lo dejan fuera y dicen cuántos dejaron fuera.',
    };
  }

  // ── Interno ─────────────────────────────────────────────────────────────

  /**
   * El aviso de que el niño SÍ está en el plantel: «entró», con la hora en que se registró.
   *
   * Es el mismo aviso de entrada que manda el torniquete (mismo tipo, misma preferencia de canal de la familia),
   * con un texto que dice quién lo registró y no finge una lectura del lector. Respeta la regla del plantel que
   * silencia los avisos (`SILENCIAR_AVISO_TUTOR`). Nunca rompe el marcaje: el pase de lista ya quedó guardado y, si
   * el aviso falla, se anota y se sigue; la inasistencia lee el marcaje, no el aviso, así que la familia tampoco
   * recibe un «falta» de un niño que ya está marcado.
   */
  private async avisarALasFamilias(
    tenantId: string,
    alumnos: Array<{
      id: string;
      nivel: Parameters<OrquestacionService['dictaminar']>[0]['nivel'];
      grupoId: string | null;
      persona: { id: string; nombre: string };
      tutores: Parameters<NotificacionesService['avisarAcceso']>[0]['relaciones'];
    }>,
    sentido: SentidoPaso,
    ocurrioEn: Date,
  ): Promise<number> {
    if (!this.notificaciones) return 0;
    let avisados = 0;
    for (const alumno of alumnos) {
      try {
        if (this.orquestacion) {
          const dictamen = await this.orquestacion.dictaminar({
            tenantId,
            personaId: alumno.persona.id,
            tipoPersona: 'ALUMNO',
            nivel: alumno.nivel,
            grupoId: alumno.grupoId,
            puertaId: null,
            sentido,
            ocurrioEn,
            clasificacionBase: null,
            entradaHasta: null,
          });
          if (!dictamen.avisarTutor) continue;
        }
        await this.notificaciones.avisarAcceso({
          tenantId,
          nombreAlumno: alumno.persona.nombre,
          ocurrioEn,
          sentido,
          relaciones: alumno.tutores,
          alumnoId: alumno.id,
          registroManual: true,
        });
        avisados++;
      } catch (err) {
        this.logger.warn(`Aviso del pase de lista omitido para ${alumno.id} (el marcaje ya quedó): ${String(err)}`);
      }
    }
    return avisados;
  }

  /**
   * La hora de un marcaje manual, que es una convención y no una observación.
   *
   * Si el día que se pasa lista es HOY y aún estamos dentro de él, se guarda el
   * instante de la captura: es lo único cierto que se sabe —«el maestro lo
   * tecleó a las 10:35»—. Para un día pasado se guarda el mediodía escolar,
   * que nadie puede confundir con una hora de llegada.
   *
   * Lo que NO se hace: inventar «las 7:45» porque es la hora a la que suele
   * llegar. Eso convertiría una suposición en un dato con aspecto de medición.
   */
  private horaDeConvencion(fecha: string, zona: string, ahora: Date): Date {
    const { inicio, fin } = ventanaDelDia(fecha, zona);
    if (ahora >= inicio && ahora < fin) return ahora;
    return new Date(inicio.getTime() + 12 * 3_600_000);
  }

  private exigirFecha(fecha: string | undefined, zona: string, ahora: Date): string {
    const hoy = hoyEnZona({ zona, ahora });
    if (!fecha) return hoy;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      throw new BadRequestException({
        error: 'FECHA_INVALIDA',
        message: 'La fecha va como YYYY-MM-DD, en el calendario del plantel.',
      });
    }
    if (fecha > hoy) {
      throw new BadRequestException({
        error: 'FECHA_FUTURA',
        message: 'No se pasa lista de un día que todavía no ha ocurrido.',
      });
    }
    const dias = Math.round(
      (inicioDelDiaEnZona(hoy, zona).getTime() - inicioDelDiaEnZona(fecha, zona).getTime()) /
        86_400_000,
    );
    if (dias > DIAS_ATRAS_MAXIMO) {
      throw new BadRequestException({
        error: 'FECHA_DEMASIADO_ANTIGUA',
        message: `Solo se puede pasar lista de los últimos ${DIAS_ATRAS_MAXIMO} días. Más atrás es una corrección de expediente y la hace dirección.`,
      });
    }
    return fecha;
  }

  /**
   * Un DOCENTE marca en SUS grupos vigentes y en ninguno más.
   *
   * La vigencia se resuelve donde se resuelve siempre —`DocentesService`, que
   * lee `DocenteCurso` con su `desde`/`hasta`—, no comparando contra
   * `Curso.docenteUsuarioId`, que es un testigo de migración y no decide nada.
   * Sin esto, la suplente de marzo podría marcar asistencia en mayo.
   *
   * Falla cerrado y **para toda la petición**: si un solo alumno de la lista no
   * es suyo, no se escribe nada. Escribir los que sí y callar los que no
   * dejaría un pase de lista a medias que nadie sabría que está a medias.
   */
  private async exigirAlcance(
    tenantId: string,
    quien: UsuarioActual,
    alumnos: Array<{ id: string; grupoId: string | null; persona: { nombre: string } }>,
  ) {
    if (ROLES_PLANTEL_COMPLETO.has(quien.rol)) {
      // Dirección con nivel o carrera: solo pasa lista a los suyos (todo o nada).
      await exigirAlumnosIdsEnAlcance(this.prisma, tenantId, quien, alumnos.map((a) => a.id));
      return;
    }
    if (quien.rol !== 'DOCENTE') {
      throw new ForbiddenException('Pasar lista a mano es de dirección o del maestro del grupo.');
    }

    // Pasar lista es escribir: el grupo que da o del que es titular, no los de
    // todo un nivel aunque los coordine.
    const [daClase, titular] = await Promise.all([
      this.docentes.grupoIdsQueDa(tenantId, quien.id),
      this.docentes.grupoIdsDeAlcance(tenantId, quien.id, new Date(), ['TITULAR_GRUPO']),
    ]);
    const mios = new Set([...daClase, ...titular]);
    if (mios.size === 0) {
      throw new ForbiddenException({
        error: 'SIN_GRUPOS_VIGENTES',
        message:
          'Hoy no tienes ningún grupo asignado, así que no hay lista que pasar. Si crees que es un error, dirección lo revisa en la asignación de docentes.',
      });
    }

    const ajenos = alumnos.filter((a) => !a.grupoId || !mios.has(a.grupoId));
    if (ajenos.length > 0) {
      throw new ForbiddenException({
        error: 'ALUMNO_FUERA_DE_TUS_GRUPOS',
        message: `Solo puedes pasar lista de los grupos que das hoy. Fuera de tu alcance: ${ajenos
          .map((a) => a.persona.nombre)
          .join(', ')}.`,
      });
    }
  }

  /** Expuesto para la pantalla: el día escolar de hoy según el servidor. */
  hoy(): string {
    return fechaEnZona(this.ahora(), zonaEscolar());
  }
}
