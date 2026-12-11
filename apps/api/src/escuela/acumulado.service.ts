import { ForbiddenException, Injectable } from '@nestjs/common';
import type { NivelEscolar } from '@escuela/dominio';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  acumularAlumno,
  diasHabilesDe,
  modaDeFaltas,
  type AlumnoParaAcumular,
  type DiaNoLaborableRef,
} from './dominio/acumulado';
import { fechaEnZona, hoyEnZona, inicioDelDiaEnZona, zonaEscolar } from './dominio/zona-escolar';
import { dondeCicloVigente, ORDEN_CICLO_VIGENTE } from './ciclo-vigente';

/** Lo que el portal del papá enseña por cada hijo. */
export interface AcumuladoDelHijo {
  alumnoId: string;
  nombre: string;
  nivel: NivelEscolar;
  grupoId: string | null;
  grupoNombre: string | null;
  /**
   * Qué tramo se está contando, para poder escribirlo en pantalla.
   *
   * `clave` es el `PeriodoEvaluacion.nombre`, que es **la cadena con la que se
   * guardan las calificaciones y las boletas** (ver `periodos.dto.ts`). Va
   * aparte de `nombre` porque cuando el plantel no tiene catálogo de periodos
   * el tramo sigue teniendo nombre —el ciclo, o «Últimos 30 días»— pero ya no
   * es una clave con la que se pueda filtrar nada. `null` significa
   * exactamente eso: no preguntes por este valor en otra tabla.
   */
  periodo: { nombre: string; clave: string | null; desde: string; hasta: string };
  diasHabiles: number;
  presentes: number;
  faltas: number;
  faltasJustificadas: number;
  /**
   * Días en que llegó tarde según el motor. **Solo pasos del torniquete**: la
   * hora de un marcaje manual la tecleó una persona y no prueba puntualidad
   * ninguna. Con `diasSoloConMarcajeManual > 0` esta cifra es un MÍNIMO.
   */
  retardos: number;
  /**
   * Días contados como presentes únicamente por una captura a mano —el
   * torniquete no lo vio—. No resta nada: sirve para que la pantalla pueda
   * decir «de sus 42 días presentes, 3 los puso el maestro a mano» en vez de
   * presentar los dos tipos de dato como si fueran lo mismo.
   */
  diasSoloConMarcajeManual: number;
  /**
   * Faltas de lo normal en su salón. `null` = no se compara, y hay dos
   * motivos distintos: el grupo tiene menos de cinco alumnos, o el hijo no
   * está asignado a ningún grupo. En los dos casos la pantalla se calla.
   */
  faltasTipicasDelGrupo: number | null;
}

/**
 * El acumulado de faltas del periodo, para el portal del tutor.
 *
 * ── Qué contesta y por qué esa pregunta ──
 *
 * El portal contestaba «¿llegó hoy?». La evidencia dice que lo que mueve el
 * comportamiento no es el dato de hoy sino el ACUMULADO, y que decirlo
 * comparado con el grupo funciona mejor que decirlo solo. El porqué, con las
 * cifras y las fuentes, está escrito en `dominio/acumulado.ts`.
 *
 * ── Por qué es un servicio aparte y no un método de InasistenciaService ──
 *
 * Aquel motor decide si HOY alguien está ausente: mira la hora de corte del
 * nivel, la salud de las puertas y los candados de concentración, y su salida
 * dispara avisos. Esto mira hacia atrás sobre hechos ya ocurridos y no dispara
 * nada. Mezclarlos obligaría a que cada consulta del portal del papá arrastrara
 * la maquinaria de detección del día.
 *
 * ── Presupuesto de consultas: cinco, y ninguna dentro de un bucle ──
 *
 * Los hijos, el periodo, los días no laborables, los marcajes y los
 * justificantes. Los compañeros de grupo entran en las mismas consultas de
 * marcajes y justificantes, filtrando por `grupoId`, no una por alumno.
 */
@Injectable()
export class AcumuladoService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * El acumulado de los hijos de UN tutor. Es lo que pide el portal.
   *
   * El alcance se queda corto a propósito: los hijos y sus compañeros de
   * grupo, nadie más. Una petición del papá no tiene por qué recorrer el
   * plantel entero, ni siquiera para leerlo.
   */
  async delTutor(tenantId: string, tutorId: string | null | undefined): Promise<AcumuladoDelHijo[]> {
    if (!tutorId) {
      throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
    }

    const hijos = await this.prisma.alumno.findMany({
      where: { tenantId, activo: true, tutores: { some: { tutorId } } },
      select: { id: true, grupoId: true },
    });
    if (hijos.length === 0) return [];

    const grupoIds = [...new Set(hijos.map((h) => h.grupoId).filter((g): g is string => !!g))];
    const porAlumno = await this.calcular(tenantId, {
      tenantId,
      activo: true,
      OR: [
        { tutores: { some: { tutorId } } },
        ...(grupoIds.length ? [{ grupoId: { in: grupoIds } }] : []),
      ],
    });

    return hijos
      .map((h) => porAlumno.get(h.id))
      .filter((a): a is AcumuladoDelHijo => a !== undefined);
  }

  /**
   * El acumulado de TODO el plantel, en una sola pasada.
   *
   * Existe por el digest semanal, que antes llamaba a `delTutor` una vez por
   * tutor: con 231 tutores eso eran más de mil consultas y los marcajes de
   * cada grupo se releían una vez por cada padre de ese grupo. El mismo
   * cálculo, hecho una vez, es el que ya estaba resolviendo el resto del
   * proyecto —«no bajar el plantel entero» es precisamente lo que no hay que
   * hacer una vez por fila—.
   */
  async deTodoElPlantel(tenantId: string): Promise<Map<string, AcumuladoDelHijo>> {
    return this.calcular(tenantId, { tenantId, activo: true });
  }

  /**
   * El cálculo, con el universo de alumnos que se le pase.
   *
   * Ese universo es a la vez lo que se devuelve y la base de la comparación:
   * la moda del grupo sale de los alumnos que entren aquí, así que quien
   * llame tiene que incluir a los compañeros si quiere comparar.
   */
  private async calcular(
    tenantId: string,
    alcance: Prisma.AlumnoWhereInput,
  ): Promise<Map<string, AcumuladoDelHijo>> {
    const zona = zonaEscolar();
    const hoy = hoyEnZona({ zona });
    const tramo = await this.tramo(tenantId, hoy, zona);

    // Los días que el plantel no abrió. Se piden una vez para todo el rango y
    // el filtro por nivel lo hace el dominio, que ya sabe la regla.
    const noLaborables = await this.prisma.diaNoLaborable.findMany({
      where: {
        tenantId,
        fecha: { gte: inicioDelDiaEnZona(tramo.desde, zona), lte: inicioDelDiaEnZona(tramo.hasta, zona) },
      },
      select: { fecha: true, nivel: true },
    });
    const dias: DiaNoLaborableRef[] = noLaborables.map((d) => ({
      fecha: fechaEnZona(d.fecha, 'UTC'),
      nivel: d.nivel,
    }));

    /* Los compañeros de grupo entran en el universo porque de ellos sale la
       comparación — y solo eso: nunca un nombre, solo una moda. */
    const delUniverso = await this.prisma.alumno.findMany({
      where: alcance,
      select: {
        id: true,
        nivel: true,
        grupoId: true,
        persona: { select: { nombre: true } },
        grupo: { select: { nombre: true } },
      },
    });
    const ids = delUniverso.map((a) => a.id);

    const inicio = inicioDelDiaEnZona(tramo.desde, zona);
    const finExclusivo = new Date(inicioDelDiaEnZona(tramo.hasta, zona).getTime() + 86_400_000);

    /* T1-DOCENTE — se traen TODOS los orígenes, y `origen` viene en el select.
       La asimetría es deliberada y es la regla de la casa:

         · ¿VINO?  se cuenta con todos los orígenes. Si el lector murió y el
           maestro pasó lista a mano, el niño vino: contarlo como falta sería
           castigarlo por una avería.
         · ¿A QUÉ HORA? solo con TORNIQUETE. La hora de un marcaje manual es
           una convención tecleada por una persona; un retardo derivado de ella
           sería un invento con formato de dato. */
    const marcajes = await this.prisma.asistenciaMarcaje.findMany({
      where: {
        tenantId,
        alumnoId: { in: ids },
        ocurrioEn: { gte: inicio, lt: finExclusivo },
        // Solo entradas: una salida sin entrada no prueba que vino, y el
        // sentido puede llegar DESCONOCIDO si la puerta no está configurada.
        sentido: 'ENTRADA',
      },
      select: { alumnoId: true, ocurrioEn: true, clasificacion: true, origen: true },
    });

    const justificantes = await this.prisma.justificante.findMany({
      where: {
        tenantId,
        // Solo vale el APROBADO (Adam, 05-12-2026, e).
        estado: 'APROBADO',
        alumnoId: { in: ids },
        desde: { lte: inicioDelDiaEnZona(tramo.hasta, zona) },
        hasta: { gte: inicio },
      },
      select: { alumnoId: true, desde: true, hasta: true },
    });

    /* ── Del renglón de base de datos al dato del dominio ──────────────── */

    const entradasPorAlumno = new Map<string, Set<string>>();
    const retardosPorAlumno = new Map<string, Set<string>>();
    /* Días que constan SOLO por una captura a mano. No cambian ninguna cifra;
       existen para poder decirlo en pantalla en vez de callarlo. */
    const soloManualPorAlumno = new Map<string, Set<string>>();
    const delTorniquete = new Map<string, Set<string>>();
    const anota = (mapa: Map<string, Set<string>>, alumnoId: string, dia: string) => {
      const previo = mapa.get(alumnoId);
      if (previo) previo.add(dia);
      else mapa.set(alumnoId, new Set([dia]));
    };

    for (const m of marcajes) {
      const dia = fechaEnZona(m.ocurrioEn, zona);
      anota(entradasPorAlumno, m.alumnoId, dia);
      if (m.origen === 'TORNIQUETE') {
        anota(delTorniquete, m.alumnoId, dia);
        // El veredicto del motor solo vale sobre una hora observada. Un
        // RETARDO colgado de un marcaje que no vio la máquina no se cuenta:
        // ni aunque una reclasificación vieja se lo haya estampado.
        if (m.clasificacion === 'RETARDO') anota(retardosPorAlumno, m.alumnoId, dia);
      } else {
        anota(soloManualPorAlumno, m.alumnoId, dia);
      }
    }
    // «Solo manual» es de verdad solo: si ese día también pasó por el lector,
    // el día no tiene nada de excepcional y no hay nada que advertir.
    for (const [alumnoId, dias] of soloManualPorAlumno) {
      for (const dia of delTorniquete.get(alumnoId) ?? []) dias.delete(dia);
    }

    const justificantesPorAlumno = new Map<string, { desde: string; hasta: string }[]>();
    for (const j of justificantes) {
      const lista = justificantesPorAlumno.get(j.alumnoId) ?? [];
      lista.push({ desde: fechaEnZona(j.desde, 'UTC'), hasta: fechaEnZona(j.hasta, 'UTC') });
      justificantesPorAlumno.set(j.alumnoId, lista);
    }

    const paraAcumular = (a: { id: string; nivel: NivelEscolar; grupoId: string | null }): AlumnoParaAcumular => ({
      alumnoId: a.id,
      nivel: a.nivel,
      grupoId: a.grupoId,
      diasConEntrada: [...(entradasPorAlumno.get(a.id) ?? [])],
      diasConRetardo: [...(retardosPorAlumno.get(a.id) ?? [])],
      justificantes: justificantesPorAlumno.get(a.id) ?? [],
    });

    // Los días hábiles se calculan una vez por NIVEL, no por alumno: dos
    // hermanos de primaria comparten calendario.
    const habilesPorNivel = new Map<NivelEscolar, string[]>();
    const habilesDe = (nivel: NivelEscolar) => {
      const previo = habilesPorNivel.get(nivel);
      if (previo) return previo;
      const calculado = diasHabilesDe(tramo.desde, tramo.hasta, nivel, dias);
      habilesPorNivel.set(nivel, calculado);
      return calculado;
    };

    /* La moda de faltas por grupo, sobre TODOS los alumnos del grupo. */
    const faltasPorGrupo = new Map<string, number[]>();
    for (const a of delUniverso) {
      if (!a.grupoId) continue;
      const r = acumularAlumno(paraAcumular(a), habilesDe(a.nivel));
      const lista = faltasPorGrupo.get(a.grupoId) ?? [];
      lista.push(r.faltas);
      faltasPorGrupo.set(a.grupoId, lista);
    }

    const porAlumno = new Map<string, AcumuladoDelHijo>();
    for (const a of delUniverso) {
      const r = acumularAlumno(paraAcumular(a), habilesDe(a.nivel));
      porAlumno.set(a.id, {
        alumnoId: a.id,
        nombre: a.persona.nombre,
        nivel: a.nivel,
        grupoId: a.grupoId,
        grupoNombre: a.grupo?.nombre ?? null,
        periodo: tramo,
        diasHabiles: r.diasHabiles,
        presentes: r.presentes,
        faltas: r.faltas,
        faltasJustificadas: r.faltasJustificadas,
        retardos: r.retardos,
        faltasTipicasDelGrupo: a.grupoId
          ? modaDeFaltas(faltasPorGrupo.get(a.grupoId) ?? [])
          : null,
        diasSoloConMarcajeManual: (soloManualPorAlumno.get(a.id) ?? new Set()).size,
      });
    }
    return porAlumno;
  }

  /**
   * Qué tramo se cuenta: el periodo de evaluación en curso si lo hay.
   *
   * Se prefiere el periodo y no el ciclo entero porque es la unidad en la que
   * el colegio piensa y en la que se emite la boleta: «lleva 3 faltas este
   * bimestre» acciona, «lleva 19 desde agosto» abruma y no dice si va peor o
   * mejor que antes.
   *
   * Sin periodos dados de alta —que es el estado de muchos planteles— se cae al
   * ciclo vigente, y sin ciclo, a los últimos 30 días. Nunca se devuelve un
   * rango vacío: una pantalla sin cifra es peor que una cifra con menos
   * contexto, mientras se diga de qué tramo es.
   */
  private async tramo(
    tenantId: string,
    hoy: string,
    zona: string,
  ): Promise<{ nombre: string; clave: string | null; desde: string; hasta: string }> {
    const ahora = inicioDelDiaEnZona(hoy, zona);

    const periodo = await this.prisma.periodoEvaluacion.findFirst({
      where: { tenantId, inicia: { lte: ahora }, termina: { gte: ahora } },
      orderBy: { inicia: 'desc' },
      select: { nombre: true, inicia: true, termina: true },
    });
    if (periodo) {
      return {
        nombre: periodo.nombre,
        // La clave con la que se guardan calificaciones y boletas.
        clave: periodo.nombre,
        desde: fechaEnZona(periodo.inicia, zona),
        // Nunca se cuenta hacia el futuro: los días que faltan del periodo no
        // son faltas, y meterlos daría un número que crece solo.
        hasta: hoy,
      };
    }

    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(tenantId),
      orderBy: ORDEN_CICLO_VIGENTE,
      select: { nombre: true, inicia: true },
    });
    if (ciclo) {
      return { nombre: ciclo.nombre, clave: null, desde: fechaEnZona(ciclo.inicia, zona), hasta: hoy };
    }

    const hace30 = new Date(ahora.getTime() - 30 * 86_400_000);
    return { nombre: 'Últimos 30 días', clave: null, desde: fechaEnZona(hace30, zona), hasta: hoy };
  }
}
