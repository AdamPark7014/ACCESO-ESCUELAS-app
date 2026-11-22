import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { ClasificacionPaso, NivelEscolar, OrigenMarcaje } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JornadaEscolar } from './dominio/acceso';
import {
  fechaEnZona,
  hoyEnZona,
  inicioDelDiaEnZona,
  ventanaDelDia,
  zonaEscolar,
} from './dominio/zona-escolar';
import {
  clasificarPasoObservado,
  esHoraValida,
  JORNADA_POR_OMISION,
  minutosDeHhMm,
  NIVELES,
} from './jornada.dominio';
import { OrquestacionService } from './orquestacion/orquestacion.service';

/** La jornada de un nivel, con el aviso de si la escuela ya la configuró. */
export interface JornadaDeNivel extends JornadaEscolar {
  nivel: NivelEscolar;
  antiPassbackMin: number;
  /**
   * `false` = son las horas de fábrica, nadie del plantel las ha revisado.
   * La interfaz debe poder decirlo: un retardo calculado contra un valor
   * que nadie eligió es exactamente lo que este trabajo vino a quitar.
   */
  configurada: boolean;
  actualizadoEn: Date | null;
}

export interface JornadaDelPlantel {
  /** Zona IANA en la que se leen `entradaDesde` y `entradaHasta`. */
  zona: string;
  niveles: JornadaDeNivel[];
}

export interface CambioDeJornada {
  entradaDesde?: string;
  entradaHasta?: string;
  antiPassbackMin?: number;
}

export interface RangoReclasificacion {
  /** «YYYY-MM-DD» en el calendario del plantel. Ambos extremos inclusivos. */
  desde: string;
  hasta: string;
  /**
   * Por omisión solo toca los marcajes sin clasificar. Ponerlo en `false` es
   * pisar veredictos ya emitidos con la jornada de hoy: se permite, pero hay
   * que pedirlo.
   */
  soloSinClasificar?: boolean;
  limite?: number;
}

/** Tope por llamada. Reclasificar el histórico se hace en tandas, a mano. */
const LIMITE_POR_OMISION = 5_000;
const LIMITE_MAXIMO = 50_000;

/** Vida de la caché de jornadas. Corta: es un dato que casi nunca cambia. */
const CACHE_MS = 60_000;

/**
 * La jornada del plantel: leerla, cambiarla y aplicarla al pasado.
 *
 * La caché existe porque `proyectarDesdeEventos` procesa tandas de 500
 * eventos y sin ella cada uno pagaría una consulta por la misma fila.
 * Se invalida al escribir, así que un cambio de hora se ve al instante en el
 * mismo proceso; en un despliegue con varias instancias tarda un minuto en
 * propagarse, que para una hora de entrada es de sobra.
 */
@Injectable()
export class JornadaService {
  private readonly cache = new Map<
    string,
    { expira: number; porNivel: Map<NivelEscolar, JornadaDeNivel> }
  >();

  constructor(
    private readonly prisma: PrismaService,
    // ORQUESTACION — opcional para que las pruebas que no la usan sigan igual.
    @Optional() private readonly orquestacion?: OrquestacionService,
  ) {}

  /** Los cuatro niveles, siempre: los que faltan salen con las horas de fábrica. */
  async leer(tenantId: string): Promise<JornadaDelPlantel> {
    const porNivel = await this.porNivel(tenantId);
    return {
      zona: zonaEscolar(),
      niveles: NIVELES.map((n) => porNivel.get(n)!),
    };
  }

  async paraNivel(tenantId: string, nivel: NivelEscolar): Promise<JornadaDeNivel> {
    return (await this.porNivel(tenantId)).get(nivel)!;
  }

  /**
   * Escritura por nivel. Valida el formato y que la ventana no esté al revés:
   * una jornada que termina antes de empezar convierte a todo el plantel en
   * retardo, y ese es el tipo de error que nadie revisa hasta el boletín.
   */
  async actualizar(
    tenantId: string,
    nivel: NivelEscolar,
    cambios: CambioDeJornada,
  ): Promise<JornadaDeNivel> {
    const existe = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException('Plantel no encontrado');

    const actual = await this.paraNivel(tenantId, nivel);
    const entradaDesde = cambios.entradaDesde ?? actual.entradaDesde;
    const entradaHasta = cambios.entradaHasta ?? actual.entradaHasta;
    const antiPassbackMin = cambios.antiPassbackMin ?? actual.antiPassbackMin;

    if (!esHoraValida(entradaDesde) || !esHoraValida(entradaHasta)) {
      throw new BadRequestException({
        error: 'HORA_INVALIDA',
        message: 'Las horas van en formato de 24 h con dos dígitos, «07:30».',
      });
    }
    if (minutosDeHhMm(entradaHasta)! < minutosDeHhMm(entradaDesde)!) {
      throw new BadRequestException({
        error: 'VENTANA_INVERTIDA',
        message: 'La hora límite no puede ser anterior a la hora de apertura.',
      });
    }
    if (!Number.isInteger(antiPassbackMin) || antiPassbackMin < 0 || antiPassbackMin > 720) {
      throw new BadRequestException({
        error: 'ANTIPASSBACK_INVALIDO',
        message: 'El anti-passback va en minutos enteros, de 0 (apagado) a 720.',
      });
    }

    await this.prisma.jornadaEscolar.upsert({
      where: { tenantId_nivel: { tenantId, nivel } },
      create: { tenantId, nivel, entradaDesde, entradaHasta, antiPassbackMin },
      update: { entradaDesde, entradaHasta, antiPassbackMin },
    });
    this.cache.delete(tenantId);
    return this.paraNivel(tenantId, nivel);
  }

  /**
   * Reclasifica marcajes ya guardados. Operación EXPLÍCITA: nadie la dispara
   * al arrancar el servidor, porque cambiar de golpe el veredicto de 23 mil
   * pasos es la clase de cosa que un director tiene que poder pedir, ver y
   * deshacer — no encontrarse un lunes.
   *
   * Reversible con `limpiar()`, que devuelve el rango a «sin clasificar».
   */
  async reclasificar(tenantId: string, rango: RangoReclasificacion) {
    const { inicio, fin, limite } = this.rango(rango);
    const soloSinClasificar = rango.soloSinClasificar !== false;
    const zona = zonaEscolar();
    const porNivel = await this.porNivel(tenantId);

    // T1-DOCENTE — SOLO lo que vio el torniquete.
    //
    // `clasificarPasoObservado` contesta «¿a qué hora llegó?» comparando
    // `ocurrioEn` con la jornada del nivel. Eso solo tiene sentido si
    // `ocurrioEn` es una observación. En un marcaje MANUAL no lo es: es la
    // hora a la que un adulto se acordó de teclearlo, muchas veces al final de
    // la jornada. Reclasificarlo le estamparía un ENTRADA o un RETARDO con
    // aspecto de veredicto del motor, y de ahí pasaría —callado— al acumulado
    // del portal y al pase de lista. Justo los días que el lector falló.
    const criterioOrigen = { origen: 'TORNIQUETE' as const };

    const marcajes = await this.prisma.asistenciaMarcaje.findMany({
      where: {
        tenantId,
        ocurrioEn: { gte: inicio, lt: fin },
        ...criterioOrigen,
        ...(soloSinClasificar ? { clasificacion: null } : {}),
      },
      select: {
        id: true,
        alumnoId: true,
        ocurrioEn: true,
        sentido: true,
        exitoso: true,
        clasificacion: true,
        alumno: {
          select: {
            activo: true,
            nivel: true,
            credencialAlterna: true,
            personaId: true,
            grupoId: true,
          },
        },
        evento: { select: { puertaId: true } },
      },
      // El orden importa: el anti-passback compara cada paso con el anterior
      // del mismo alumno y sentido, y para eso hay que recorrerlos en orden.
      orderBy: [{ alumnoId: 'asc' }, { ocurrioEn: 'asc' }],
      take: limite,
    });

    // ORQUESTACION — las reglas del plantel que relajan la puntualidad
    // (tolerancia, permiso de retardo) también rigen al reclasificar; si no,
    // reclasificar devolvería a RETARDO lo que en vivo una regla perdonó.
    // Se cargan una vez, con los días sin clases del rango, para no hacer una
    // consulta por paso. Se aplican las reglas de HOY, igual que la jornada.
    const reglas = this.orquestacion ? await this.orquestacion.reglasActivas(tenantId) : [];
    const sinClases =
      reglas.length > 0 ? await this.diasSinClases(tenantId, inicio, fin) : new Set<string>();

    const ultimoPaso = new Map<string, number>();
    const porVeredicto = new Map<ClasificacionPaso, string[]>();
    let sinCambio = 0;

    for (const m of marcajes) {
      const jornada = porNivel.get(m.alumno.nivel)!;
      const llave = `${m.alumnoId}|${m.sentido}`;
      const previo = ultimoPaso.get(llave);
      ultimoPaso.set(llave, m.ocurrioEn.getTime());

      const base = clasificarPasoObservado({
        alumnoActivo: m.alumno.activo,
        nivel: m.alumno.nivel,
        credencialAlterna: m.alumno.credencialAlterna,
        sentido: m.sentido,
        exitoso: m.exitoso,
        ocurrioEn: m.ocurrioEn,
        zona,
        jornada,
        antiPassbackMin: jornada.antiPassbackMin,
        minutosDesdeUltimoPasoMismoSentido:
          previo === undefined
            ? null
            : Math.floor((m.ocurrioEn.getTime() - previo) / 60_000),
      });
      const veredicto =
        base === 'RETARDO' && reglas.length > 0 && this.orquestacion
          ? (this.orquestacion.ajustarPuntualidad(
              {
                tenantId,
                personaId: m.alumno.personaId,
                tipoPersona: 'ALUMNO',
                nivel: m.alumno.nivel,
                grupoId: m.alumno.grupoId,
                puertaId: m.evento?.puertaId ?? null,
                sentido: m.sentido,
                ocurrioEn: m.ocurrioEn,
                clasificacionBase: base,
                entradaHasta: jornada.entradaHasta,
              },
              reglas,
              this.esSinClases(sinClases, m.ocurrioEn, m.alumno.nivel, zona),
              zona,
            ) ?? base)
          : base;

      if (veredicto === m.clasificacion) {
        sinCambio++;
        continue;
      }
      const lote = porVeredicto.get(veredicto) ?? [];
      lote.push(m.id);
      porVeredicto.set(veredicto, lote);
    }

    const cambiados: Partial<Record<ClasificacionPaso, number>> = {};
    for (const [veredicto, ids] of porVeredicto) {
      const r = await this.prisma.asistenciaMarcaje.updateMany({
        where: { id: { in: ids } },
        data: { clasificacion: veredicto },
      });
      cambiados[veredicto] = r.count;
    }

    // Nunca se descartan en silencio: el informe dice a cuántos no llegó y por
    // qué. Sin esta línea, «evaluados: 480» de un día con el lector muerto
    // parecería el día entero.
    const otrosOrigenes = await this.prisma.asistenciaMarcaje.groupBy({
      by: ['origen'],
      where: {
        tenantId,
        ocurrioEn: { gte: inicio, lt: fin },
        origen: { not: 'TORNIQUETE' },
        ...(soloSinClasificar ? { clasificacion: null } : {}),
      },
      _count: { _all: true },
    });

    return {
      desde: rango.desde,
      hasta: rango.hasta,
      soloSinClasificar,
      evaluados: marcajes.length,
      sinCambio,
      cambiados,
      /**
       * Marcajes del rango que NO se tocaron por no venir del torniquete.
       * Vacío casi siempre; con cifras el día que el lector falló.
       */
      sinTocarPorOrigen: Object.fromEntries(
        otrosOrigenes.map((f) => [f.origen, f._count._all]),
      ) as Partial<Record<OrigenMarcaje, number>>,
      criterioDeOrigen:
        'Solo se reclasifica lo que vio el torniquete: la puntualidad de un marcaje manual no existe, porque su hora es una convención y no una observación.',
      // Si se llenó el tope hay más pasado que reclasificar: se avisa en vez
      // de dejar que el operador crea que ya terminó.
      truncado: marcajes.length === limite,
    };
  }

  /** Días sin clases del rango, como «AAAA-MM-DD|NIVEL» o «AAAA-MM-DD|*». */
  private async diasSinClases(tenantId: string, inicio: Date, fin: Date): Promise<Set<string>> {
    const desde = new Date(inicio.getTime() - 86_400_000);
    const dias = await this.prisma.diaNoLaborable.findMany({
      where: { tenantId, fecha: { gte: desde, lte: fin } },
      select: { fecha: true, nivel: true },
    });
    return new Set(dias.map((d) => `${d.fecha.toISOString().slice(0, 10)}|${d.nivel ?? '*'}`));
  }

  private esSinClases(dias: Set<string>, instante: Date, nivel: NivelEscolar, zona: string): boolean {
    if (dias.size === 0) return false;
    const fecha = fechaEnZona(instante, zona);
    return dias.has(`${fecha}|*`) || dias.has(`${fecha}|${nivel}`);
  }

  /** El deshacer de `reclasificar`: devuelve el rango a «sin clasificar». */
  async limpiar(tenantId: string, rango: { desde: string; hasta: string }) {
    const { inicio, fin } = this.rango(rango);
    const r = await this.prisma.asistenciaMarcaje.updateMany({
      where: {
        tenantId,
        ocurrioEn: { gte: inicio, lt: fin },
        clasificacion: { not: null },
      },
      data: { clasificacion: null },
    });
    return { desde: rango.desde, hasta: rango.hasta, limpiados: r.count };
  }

  /**
   * Cuántas entradas puntuales, retardos y salidas tiene un día del
   * calendario escolar según el veredicto guardado. `sinClasificar` es la
   * cuenta honesta de lo que todavía no ha pasado por el motor: sin ella,
   * un día viejo se vería como un día sin un solo retardo.
   *
   * T1-DOCENTE — **esto es un informe de PUNTUALIDAD, así que solo cuenta
   * TORNIQUETE.** Un marcaje capturado a mano dice que el alumno vino, no a
   * qué hora: su `ocurrioEn` es una convención. Sumarlo aquí inflaría las
   * entradas puntuales precisamente el día en que el lector falló, que es el
   * día en que alguien va a mirar esta pantalla.
   *
   * Y no se descartan en silencio: `fueraDePuntualidad` dice cuántos quedaron
   * fuera y de qué origen. Quien quiera saber quién VINO —con todos los
   * orígenes— tiene `GET /asistencia` y el motor de inasistencia, que sí los
   * cuentan todos.
   */
  async resumenDelDia(tenantId: string, fechaIso?: string) {
    const zona = zonaEscolar();
    const dia = fechaIso ?? hoyEnZona({ zona });
    const { inicio, fin } = ventanaDelDia(dia, zona);

    // Una sola consulta para las dos preguntas: el veredicto y de dónde vino.
    const filas = await this.prisma.asistenciaMarcaje.groupBy({
      by: ['clasificacion', 'origen'],
      where: { tenantId, ocurrioEn: { gte: inicio, lt: fin } },
      _count: { _all: true },
    });

    const delTorniquete = filas.filter((f) => f.origen === 'TORNIQUETE');
    const deOtroOrigen = filas.filter((f) => f.origen !== 'TORNIQUETE');

    const cuenta = (c: ClasificacionPaso | null) =>
      delTorniquete
        .filter((f) => f.clasificacion === c)
        .reduce((total, f) => total + f._count._all, 0);

    const porOrigen: Partial<Record<OrigenMarcaje, number>> = {};
    for (const f of deOtroOrigen) {
      porOrigen[f.origen] = (porOrigen[f.origen] ?? 0) + f._count._all;
    }

    return {
      fecha: dia,
      zona,
      entradas: cuenta('ENTRADA'),
      retardos: cuenta('RETARDO'),
      salidas: cuenta('SALIDA'),
      ninguna: cuenta('NINGUNA'),
      sinClasificar: cuenta(null),
      /**
       * Marcajes de ese día que este informe NO cuenta, por origen. Con
       * `total > 0` las cifras de arriba son de la parte del día que vio la
       * máquina, y la pantalla tiene que decirlo.
       */
      fueraDePuntualidad: {
        total: deOtroOrigen.reduce((t, f) => t + f._count._all, 0),
        porOrigen,
        motivo:
          'La puntualidad solo se mide con pasos observados por el torniquete. Un marcaje manual prueba que el alumno vino, no la hora a la que llegó.',
      },
    };
  }

  // ── interno ───────────────────────────────────────────────────────────────

  private diaSiguiente(fechaIso: string): string {
    return new Date(Date.parse(`${fechaIso}T00:00:00Z`) + 86_400_000)
      .toISOString()
      .slice(0, 10);
  }

  private rango(r: { desde: string; hasta: string; limite?: number }) {
    const zona = zonaEscolar();
    const iso = /^\d{4}-\d{2}-\d{2}$/;
    if (!iso.test(r.desde ?? '') || !iso.test(r.hasta ?? '')) {
      throw new BadRequestException({
        error: 'RANGO_INVALIDO',
        message: 'Las fechas van como YYYY-MM-DD, en el calendario del plantel.',
      });
    }
    if (r.hasta < r.desde) {
      throw new BadRequestException({
        error: 'RANGO_INVERTIDO',
        message: '«hasta» no puede ser anterior a «desde».',
      });
    }
    const limite = Math.min(Math.max(1, r.limite ?? LIMITE_POR_OMISION), LIMITE_MAXIMO);
    return {
      inicio: inicioDelDiaEnZona(r.desde, zona),
      fin: inicioDelDiaEnZona(this.diaSiguiente(r.hasta), zona),
      limite,
    };
  }

  private async porNivel(
    tenantId: string,
  ): Promise<Map<NivelEscolar, JornadaDeNivel>> {
    const guardado = this.cache.get(tenantId);
    if (guardado && guardado.expira > Date.now()) return guardado.porNivel;

    const filas = await this.prisma.jornadaEscolar.findMany({ where: { tenantId } });
    const porNivel = new Map<NivelEscolar, JornadaDeNivel>();
    for (const nivel of NIVELES) {
      const fila = filas.find((f) => f.nivel === nivel);
      porNivel.set(nivel, {
        nivel,
        entradaDesde: fila?.entradaDesde ?? JORNADA_POR_OMISION[nivel].entradaDesde,
        entradaHasta: fila?.entradaHasta ?? JORNADA_POR_OMISION[nivel].entradaHasta,
        antiPassbackMin: fila?.antiPassbackMin ?? 0,
        configurada: Boolean(fila),
        actualizadoEn: fila?.actualizadoEn ?? null,
      });
    }
    this.cache.set(tenantId, { expira: Date.now() + CACHE_MS, porNivel });
    return porNivel;
  }
}
