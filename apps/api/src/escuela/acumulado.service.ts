import { ForbiddenException, Injectable } from '@nestjs/common';
import type { NivelEscolar } from '@escuela/dominio';
import { PrismaService } from '../prisma/prisma.service';
import {
  acumularAlumno,
  diasHabilesDe,
  modaDeFaltas,
  type AlumnoParaAcumular,
  type DiaNoLaborableRef,
} from './dominio/acumulado';
import { fechaEnZona, hoyEnZona, inicioDelDiaEnZona, zonaEscolar } from './dominio/zona-escolar';

/** Lo que el portal del papá enseña por cada hijo. */
export interface AcumuladoDelHijo {
  alumnoId: string;
  nombre: string;
  nivel: NivelEscolar;
  grupoId: string | null;
  grupoNombre: string | null;
  /** Qué tramo se está contando, para poder escribirlo en pantalla. */
  periodo: { nombre: string; desde: string; hasta: string };
  diasHabiles: number;
  presentes: number;
  faltas: number;
  faltasJustificadas: number;
  retardos: number;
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

  async delTutor(tenantId: string, tutorId: string | null | undefined): Promise<AcumuladoDelHijo[]> {
    if (!tutorId) {
      throw new ForbiddenException('Tu cuenta de tutor no está vinculada a una familia');
    }
    const zona = zonaEscolar();
    const hoy = hoyEnZona({ zona });

    const hijos = await this.prisma.alumno.findMany({
      where: { tenantId, activo: true, tutores: { some: { tutorId } } },
      select: {
        id: true,
        nivel: true,
        grupoId: true,
        persona: { select: { nombre: true } },
        grupo: { select: { id: true, nombre: true } },
      },
    });
    if (hijos.length === 0) return [];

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

    /* El universo a contar: los hijos y sus compañeros de grupo. Los
       compañeros hacen falta para la comparación y solo para eso — de ellos
       nunca sale un nombre, solo una moda. */
    const grupoIds = [...new Set(hijos.map((h) => h.grupoId).filter((g): g is string => !!g))];
    const alcance = {
      tenantId,
      activo: true,
      OR: [
        { tutores: { some: { tutorId } } },
        ...(grupoIds.length ? [{ grupoId: { in: grupoIds } }] : []),
      ],
    };

    const delUniverso = await this.prisma.alumno.findMany({
      where: alcance,
      select: { id: true, nivel: true, grupoId: true },
    });
    const ids = delUniverso.map((a) => a.id);

    const inicio = inicioDelDiaEnZona(tramo.desde, zona);
    const finExclusivo = new Date(inicioDelDiaEnZona(tramo.hasta, zona).getTime() + 86_400_000);

    const marcajes = await this.prisma.asistenciaMarcaje.findMany({
      where: {
        tenantId,
        alumnoId: { in: ids },
        ocurrioEn: { gte: inicio, lt: finExclusivo },
        // Solo entradas: una salida sin entrada no prueba que vino, y el
        // sentido puede llegar DESCONOCIDO si la puerta no está configurada.
        sentido: 'ENTRADA',
      },
      select: { alumnoId: true, ocurrioEn: true, clasificacion: true },
    });

    const justificantes = await this.prisma.justificante.findMany({
      where: {
        tenantId,
        alumnoId: { in: ids },
        desde: { lte: inicioDelDiaEnZona(tramo.hasta, zona) },
        hasta: { gte: inicio },
      },
      select: { alumnoId: true, desde: true, hasta: true },
    });

    /* ── Del renglón de base de datos al dato del dominio ──────────────── */

    const entradasPorAlumno = new Map<string, Set<string>>();
    const retardosPorAlumno = new Map<string, Set<string>>();
    for (const m of marcajes) {
      const dia = fechaEnZona(m.ocurrioEn, zona);
      (entradasPorAlumno.get(m.alumnoId) ?? entradasPorAlumno.set(m.alumnoId, new Set()).get(m.alumnoId)!).add(dia);
      if (m.clasificacion === 'RETARDO') {
        (retardosPorAlumno.get(m.alumnoId) ?? retardosPorAlumno.set(m.alumnoId, new Set()).get(m.alumnoId)!).add(dia);
      }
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

    return hijos.map((h) => {
      const r = acumularAlumno(paraAcumular({ id: h.id, nivel: h.nivel, grupoId: h.grupoId }), habilesDe(h.nivel));
      return {
        alumnoId: h.id,
        nombre: h.persona.nombre,
        nivel: h.nivel,
        grupoId: h.grupoId,
        grupoNombre: h.grupo?.nombre ?? null,
        periodo: tramo,
        diasHabiles: r.diasHabiles,
        presentes: r.presentes,
        faltas: r.faltas,
        faltasJustificadas: r.faltasJustificadas,
        retardos: r.retardos,
        faltasTipicasDelGrupo: h.grupoId
          ? modaDeFaltas(faltasPorGrupo.get(h.grupoId) ?? [])
          : null,
      };
    });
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
  ): Promise<{ nombre: string; desde: string; hasta: string }> {
    const ahora = inicioDelDiaEnZona(hoy, zona);

    const periodo = await this.prisma.periodoEvaluacion.findFirst({
      where: { tenantId, inicia: { lte: ahora }, termina: { gte: ahora } },
      orderBy: { inicia: 'desc' },
      select: { nombre: true, inicia: true, termina: true },
    });
    if (periodo) {
      return {
        nombre: periodo.nombre,
        desde: fechaEnZona(periodo.inicia, zona),
        // Nunca se cuenta hacia el futuro: los días que faltan del periodo no
        // son faltas, y meterlos daría un número que crece solo.
        hasta: hoy,
      };
    }

    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: { tenantId, vigente: true },
      select: { nombre: true, inicia: true },
    });
    if (ciclo) {
      return { nombre: ciclo.nombre, desde: fechaEnZona(ciclo.inicia, zona), hasta: hoy };
    }

    const hace30 = new Date(ahora.getTime() - 30 * 86_400_000);
    return { nombre: 'Últimos 30 días', desde: fechaEnZona(hace30, zona), hasta: hoy };
  }
}
