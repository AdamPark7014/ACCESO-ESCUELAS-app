import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MOTIVOS_BLOQUEO_INSCRIPCION, type MotivoBloqueoInscripcion } from '@escuela/dominio';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { sincronizarBloqueoAdeudo } from './poliza';

export interface CitasEnLoteDto {
  /** Carreras a las que se dan citas; vacío = todas. */
  programaIds?: string[];
  /** Primera cita (ISO). */
  desde?: string;
  /** Minutos entre un turno y el siguiente. */
  minutosPorTurno?: number;
  /** Cuántos alumnos entran en cada turno. */
  alumnosPorTurno?: number;
  /** true = reemplaza las citas que ya tenían. */
  reemplazar?: boolean;
  confirmar?: boolean;
}

/**
 * Bloque 5: quién se inscribe cuándo (citas) y quién no puede (bloqueos). Las citas en lote van por avance: el
 * que lleva más créditos acreditados entra primero, como en Banner. El bloqueo por adeudo lo pone y lo quita el
 * sistema leyendo el estado de cuenta; los demás los pone y los libera control escolar.
 */
@Injectable()
export class CitasService {
  constructor(private readonly prisma: PrismaService) {}

  private async periodo(tenantId: string, periodoId: string) {
    const p = await this.prisma.periodoLectivo.findFirst({ where: { id: periodoId, tenantId } });
    if (!p) throw new NotFoundException('Periodo no encontrado');
    return p;
  }

  /** Universitarios activos (opcionalmente de ciertas carreras), con su carrera y sus créditos acreditados. */
  private async universitarios(tenantId: string, programaIds?: string[]) {
    const filtro = programaIds?.length
      ? {
          OR: [
            { planEstudios: { is: { programaId: { in: programaIds } } } },
            { grupo: { is: { programaId: { in: programaIds } } } },
          ],
        }
      : {};
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, activo: true, nivel: 'UNIVERSIDAD', ...filtro },
      select: {
        id: true,
        persona: { select: { nombre: true } },
        planEstudios: { select: { clave: true, programa: { select: { id: true, clave: true, nombre: true } } } },
        grupo: { select: { programa: { select: { id: true, clave: true, nombre: true } } } },
        inscripcionesSeccion: { where: { acreditada: true }, select: { curso: { select: { creditos: true } } } },
      },
    });
    return alumnos.map((a) => ({
      id: a.id,
      nombre: a.persona.nombre,
      carrera: a.planEstudios?.programa ?? a.grupo?.programa ?? null,
      plan: a.planEstudios?.clave ?? null,
      creditosAcreditados: a.inscripcionesSeccion.reduce((s, i) => s + (i.curso.creditos ?? 0), 0),
    }));
  }

  async listar(tenantId: string, periodoId: string) {
    const periodo = await this.periodo(tenantId, periodoId);
    const [alumnos, citas, bloqueos] = await Promise.all([
      this.universitarios(tenantId),
      this.prisma.citaInscripcion.findMany({ where: { tenantId, periodoId } }),
      this.prisma.bloqueoAlumno.findMany({
        where: { tenantId, liberadoEn: null },
        select: { id: true, alumnoId: true, motivo: true, descripcion: true, automatico: true, creadoEn: true },
      }),
    ]);
    const citaDe = new Map(citas.map((c) => [c.alumnoId, c]));
    const bloqueosDe = new Map<string, typeof bloqueos>();
    for (const b of bloqueos) bloqueosDe.set(b.alumnoId, [...(bloqueosDe.get(b.alumnoId) ?? []), b]);
    const filas = alumnos
      .map((a) => ({
        ...a,
        cita: citaDe.get(a.id) ? { abre: citaDe.get(a.id)!.abre, cierra: citaDe.get(a.id)!.cierra } : null,
        bloqueos: bloqueosDe.get(a.id) ?? [],
      }))
      .sort((x, y) => (x.cita?.abre.getTime() ?? Infinity) - (y.cita?.abre.getTime() ?? Infinity) || x.nombre.localeCompare(y.nombre));
    return {
      periodo,
      alumnos: filas,
      resumen: {
        alumnos: filas.length,
        conCita: filas.filter((f) => f.cita).length,
        bloqueados: filas.filter((f) => f.bloqueos.length).length,
      },
    };
  }

  /**
   * Citas en lote: turnos de `minutosPorTurno` con `alumnosPorTurno` cada uno, desde `desde`, por créditos
   * acreditados (más avance, antes). Sin `confirmar`, la vista previa con el primero y el último turno.
   */
  async enLote(tenantId: string, periodoId: string, dto: CitasEnLoteDto) {
    const periodo = await this.periodo(tenantId, periodoId);
    const desde = new Date(String(dto.desde ?? periodo.inscripcionAbre.toISOString()));
    if (Number.isNaN(desde.getTime())) throw new BadRequestException('La primera cita no es una fecha.');
    if (desde < periodo.inscripcionAbre || desde > periodo.inscripcionCierra) {
      throw new BadRequestException('La primera cita va dentro de la ventana de inscripción del periodo.');
    }
    const minutos = Math.trunc(Number(dto.minutosPorTurno ?? 30));
    const porTurno = Math.trunc(Number(dto.alumnosPorTurno ?? 25));
    if (!(minutos >= 5 && minutos <= 1440)) throw new BadRequestException('Cada turno dura de 5 minutos a un día.');
    if (!(porTurno >= 1 && porTurno <= 500)) throw new BadRequestException('Cada turno lleva de 1 a 500 alumnos.');
    const yaTienen = new Set(
      (await this.prisma.citaInscripcion.findMany({ where: { tenantId, periodoId }, select: { alumnoId: true } })).map(
        (c) => c.alumnoId,
      ),
    );
    const alumnos = (await this.universitarios(tenantId, dto.programaIds))
      .filter((a) => dto.reemplazar || !yaTienen.has(a.id))
      .sort((x, y) => y.creditosAcreditados - x.creditosAcreditados || x.nombre.localeCompare(y.nombre));
    const turnos = alumnos.map((a, i) => ({
      alumnoId: a.id,
      abre: new Date(desde.getTime() + Math.floor(i / porTurno) * minutos * 60_000),
    }));
    const ultimo = turnos.at(-1)?.abre ?? null;
    if (ultimo && ultimo > periodo.inscripcionCierra) {
      throw new BadRequestException(
        'Con esos turnos las últimas citas caen después del cierre de inscripción: usa turnos más cortos o con más alumnos.',
      );
    }
    const vista = { alumnos: turnos.length, primera: turnos[0]?.abre ?? null, ultima: ultimo, omitidos: yaTienen.size && !dto.reemplazar ? yaTienen.size : 0 };
    if (!dto.confirmar) return { confirmado: false, ...vista };
    await this.prisma.$transaction(
      async (tx) => {
        for (const t of turnos) {
          await tx.citaInscripcion.upsert({
            where: { periodoId_alumnoId: { periodoId, alumnoId: t.alumnoId } },
            create: { tenantId, periodoId, alumnoId: t.alumnoId, abre: t.abre },
            update: { abre: t.abre, cierra: null },
          });
        }
      },
      { timeout: 120_000 },
    );
    return { confirmado: true, ...vista };
  }

  /** Una cita a mano (o quitarla con `abre: null`). */
  async ponerCita(tenantId: string, periodoId: string, alumnoId: string, dto: { abre?: string | null; cierra?: string | null }) {
    await this.periodo(tenantId, periodoId);
    await this.exigirAlumno(tenantId, alumnoId);
    if (dto.abre === null) {
      await this.prisma.citaInscripcion.deleteMany({ where: { periodoId, alumnoId } });
      return { cita: null };
    }
    const abre = new Date(String(dto.abre ?? ''));
    if (Number.isNaN(abre.getTime())) throw new BadRequestException('La cita no es una fecha.');
    const cierra = dto.cierra ? new Date(dto.cierra) : null;
    if (cierra && (Number.isNaN(cierra.getTime()) || cierra <= abre)) {
      throw new BadRequestException('La cita debe cerrar después de abrir.');
    }
    const cita = await this.prisma.citaInscripcion.upsert({
      where: { periodoId_alumnoId: { periodoId, alumnoId } },
      create: { tenantId, periodoId, alumnoId, abre, cierra },
      update: { abre, cierra },
    });
    return { cita };
  }

  private async exigirAlumno(tenantId: string, alumnoId: string) {
    const a = await this.prisma.alumno.findFirst({ where: { id: alumnoId, tenantId }, select: { id: true } });
    if (!a) throw new NotFoundException('Alumno no encontrado');
  }

  // ── Bloqueos ────────────────────────────────────────────────────────────

  async bloquear(tenantId: string, alumnoId: string, dto: { motivo?: string; descripcion?: string }, actor: UsuarioActual) {
    await this.exigirAlumno(tenantId, alumnoId);
    const motivo = String(dto.motivo ?? '') as MotivoBloqueoInscripcion;
    if (!(MOTIVOS_BLOQUEO_INSCRIPCION as readonly string[]).includes(motivo) || motivo === 'ADEUDO') {
      throw new BadRequestException('Motivo: documentos, académico u otro (el de adeudo lo pone el sistema).');
    }
    const descripcion = String(dto.descripcion ?? '').trim();
    if (descripcion.length < 8 || descripcion.length > 240) {
      throw new BadRequestException('Escribe qué tiene que hacer el alumno para quitarlo (8 a 240 letras).');
    }
    return this.prisma.bloqueoAlumno.create({
      data: { tenantId, alumnoId, motivo, descripcion, creadoPorId: actor.id },
    });
  }

  async liberar(tenantId: string, bloqueoId: string, actor: UsuarioActual) {
    const b = await this.prisma.bloqueoAlumno.findFirst({ where: { id: bloqueoId, tenantId, liberadoEn: null } });
    if (!b) throw new NotFoundException('Bloqueo no encontrado o ya liberado');
    if (b.automatico) throw new BadRequestException('El bloqueo por adeudo se quita solo al quedar al corriente.');
    return this.prisma.bloqueoAlumno.update({
      where: { id: b.id },
      data: { liberadoEn: new Date(), liberadoPorId: actor.id },
    });
  }

  /** Revisa el estado de cuenta de todos los universitarios y pone o quita el bloqueo por adeudo. */
  async sincronizarAdeudos(tenantId: string, ahora = new Date()) {
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, activo: true, nivel: 'UNIVERSIDAD' },
      select: { id: true },
    });
    let bloqueados = 0;
    await this.prisma.$transaction(
      async (tx) => {
        for (const a of alumnos) if (await sincronizarBloqueoAdeudo(tx, tenantId, a.id, ahora)) bloqueados++;
      },
      { timeout: 120_000 },
    );
    return { revisados: alumnos.length, bloqueados };
  }
}
