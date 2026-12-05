import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, ReglaAcceso as ReglaFila } from '@prisma/client';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import {
  alcanceDeLaDireccion,
  exigirAlumnoEnAlcance,
  negarFueraDeAlcance,
} from '../alcance-direccion';
import type { ClasificacionPaso } from '../dominio/acceso';
import {
  orquestarPaso,
  PLANTILLAS,
  validarRegla,
  type ReglaAcceso,
} from '../dominio/orquestacion';
import { inicioDelDiaEnZona, zonaEscolar } from '../dominio/zona-escolar';
import { minutosDeHhMm } from '../jornada.dominio';
import { JornadaService } from '../jornada.service';
import type { ReglaAccesoDto, SimularPasoDto } from './orquestacion.dto';
import { OrquestacionService, reglaDesdeFila } from './orquestacion.service';

/** Los valores por omisión de una regla nueva: «todos, siempre, por cualquier puerta». */
const VACIA: Omit<ReglaAcceso, 'id' | 'nombre' | 'efecto'> = {
  activa: true,
  prioridad: 0,
  tiposPersona: [],
  niveles: [],
  grupoIds: [],
  personaIds: [],
  puertaIds: [],
  sentido: 'CUALQUIERA',
  diasSemana: [],
  horaDesde: null,
  horaHasta: null,
  vigenteDesde: null,
  vigenteHasta: null,
  calendario: 'SIEMPRE',
  toleranciaMin: null,
  severidad: 'ATENCION',
  mensaje: null,
};

/** Quita los `undefined` para que la mezcla con la regla actual no borre campos. */
function definidos<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/**
 * Alta, edición, plantillas y simulador de las reglas de acceso del plantel.
 *
 * Toda escritura invalida la caché de `OrquestacionService`, para que el
 * siguiente paso por el torniquete ya vea la regla nueva y no la de hace un
 * minuto: un permiso de salida que tarda en surtir efecto es una alerta falsa
 * en la caseta justo cuando la mamá está en la puerta.
 */
@Injectable()
export class ReglasAccesoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orquestacion: OrquestacionService,
    private readonly jornada: JornadaService,
  ) {}

  async listar(tenantId: string) {
    const [reglas, abiertas] = await Promise.all([
      this.prisma.reglaAcceso.findMany({
        where: { tenantId },
        orderBy: [{ activa: 'desc' }, { prioridad: 'desc' }, { nombre: 'asc' }],
      }),
      this.prisma.alertaAcceso.groupBy({
        by: ['reglaId'],
        where: { tenantId, estado: 'ABIERTA' },
        _count: { _all: true },
      }),
    ]);
    const porRegla = new Map(abiertas.map((a) => [a.reglaId, a._count._all]));
    return reglas.map((r) => ({ ...r, alertasAbiertas: porRegla.get(r.id) ?? 0 }));
  }

  plantillas(usadas: string[] = []) {
    return PLANTILLAS.map((p) => ({ ...p, yaUsada: usadas.includes(p.clave) }));
  }

  async plantillasDelPlantel(tenantId: string) {
    const usadas = await this.prisma.reglaAcceso.findMany({
      where: { tenantId, plantilla: { not: null } },
      select: { plantilla: true },
    });
    return this.plantillas(usadas.map((u) => u.plantilla as string));
  }

  /**
   * Una regla de acceso cambia cómo cuenta la puntualidad y qué avisos reciben las familias de niveles enteros: es del
   * plantel entero. Una dirección con nivel o carrera no la crea, edita ni borra (decisión a, 05-12-2026); administración
   * y rectoría sí. Sin asignación, 403 que dice a quién pedirla.
   */
  private async exigirPlantelEntero(tenantId: string, quien?: UsuarioActual): Promise<void> {
    if (!quien) return;
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'TODO') return;
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    throw new ForbiddenException(
      'Las reglas de acceso son de todo el plantel: pide a administración o rectoría que las cree, las cambie o las borre.',
    );
  }

  async crear(tenantId: string, dto: ReglaAccesoDto, quien?: UsuarioActual, plantilla?: string) {
    await this.exigirPlantelEntero(tenantId, quien);
    const regla = { ...VACIA, ...definidos(dto) } as Omit<ReglaAcceso, 'id'>;
    this.validar(regla);
    await this.validarReferencias(tenantId, regla);
    const fila = await this.prisma.reglaAcceso.create({
      data: {
        tenantId,
        ...this.columnas(regla),
        descripcion: dto.descripcion ?? null,
        plantilla: plantilla ?? null,
        creadoPorId: quien?.id ?? null,
      },
    });
    this.orquestacion.invalidar(tenantId);
    return fila;
  }

  async desdePlantilla(tenantId: string, clave: string, quien?: UsuarioActual) {
    const p = PLANTILLAS.find((x) => x.clave === clave);
    if (!p) throw new NotFoundException('Esa plantilla no existe.');
    // Un permiso de salida desde plantilla no sabe para quién es, y un permiso
    // «para todos» apagaría todas las alertas de salida del plantel.
    if (p.regla.efecto === 'AUTORIZAR_SALIDA') {
      throw new BadRequestException(
        'El permiso de salida necesita saber para quién es: créalo desde el formulario eligiendo alumnos, grupo o nivel.',
      );
    }
    return this.crear(tenantId, { ...p.regla, activa: true } as ReglaAccesoDto, quien, p.clave);
  }

  async actualizar(tenantId: string, id: string, dto: ReglaAccesoDto, quien?: UsuarioActual) {
    await this.exigirPlantelEntero(tenantId, quien);
    const actual = await this.buscar(tenantId, id);
    const regla = { ...reglaDesdeFila(actual), ...definidos(dto) };
    this.validar(regla);
    await this.validarReferencias(tenantId, regla);
    const fila = await this.prisma.reglaAcceso.update({
      where: { id },
      data: {
        ...this.columnas(regla),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion } : {}),
      },
    });
    this.orquestacion.invalidar(tenantId);
    return fila;
  }

  /**
   * Borra la regla. Sus alertas se quedan —con el nombre de la regla
   * congelado— porque son el registro de lo que la caseta vio y atendió.
   */
  async eliminar(tenantId: string, id: string, quien?: UsuarioActual) {
    await this.exigirPlantelEntero(tenantId, quien);
    await this.buscar(tenantId, id);
    await this.prisma.reglaAcceso.delete({ where: { id } });
    this.orquestacion.invalidar(tenantId);
    return { ok: true };
  }

  /**
   * El simulador: ¿qué pasaría si este alumno cruzara esta puerta a esta hora?
   *
   * Ejecuta el mismo `orquestarPaso` que la proyección en vivo, sobre las
   * reglas guardadas y, si viene, un borrador sin guardar. Así el director
   * prueba una regla antes de prenderla, y ve la traza completa de por qué
   * cada regla aplicó o no.
   */
  async simular(tenantId: string, dto: SimularPasoDto, quien?: UsuarioActual) {
    // La simulación con una persona devuelve su nombre, nivel y grupo: una dirección con nivel o carrera solo simula
    // a SUS alumnos (decisión a, 05-12-2026).
    const alcance = quien ? await alcanceDeLaDireccion(this.prisma, tenantId, quien) : ({ tipo: 'TODO' } as const);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    let { nivel, grupoId } = dto;
    let tipoPersona = dto.tipoPersona;
    let personaNombre: string | null = null;
    if (dto.personaId) {
      const persona = await this.prisma.persona.findFirst({
        where: { id: dto.personaId, tenantId },
        select: {
          nombre: true,
          tipo: true,
          alumno: { select: { nivel: true, grupoId: true, grupo: { select: { programaId: true } } } },
        },
      });
      if (!persona) throw new NotFoundException('Esa persona no es de este plantel.');
      if (persona.alumno && alcance.tipo !== 'TODO') exigirAlumnoEnAlcance(alcance, persona.alumno);
      personaNombre = persona.nombre;
      tipoPersona = persona.tipo;
      nivel = persona.alumno?.nivel ?? nivel;
      grupoId = persona.alumno?.grupoId ?? grupoId;
    }
    if (tipoPersona === 'ALUMNO' && !nivel) {
      throw new BadRequestException('Para simular el paso de un alumno indica su nivel o elige al alumno.');
    }

    // La clasificación base, igual que la haría el motor: salida es salida,
    // y una entrada de alumno se juzga contra la hora límite de su nivel.
    let clasificacionBase: ClasificacionPaso | null = null;
    let entradaHasta: string | null = null;
    if (tipoPersona === 'ALUMNO' && nivel) {
      const j = await this.jornada.paraNivel(tenantId, nivel);
      entradaHasta = j.entradaHasta;
      if (dto.sentido === 'SALIDA') clasificacionBase = 'SALIDA';
      else {
        const h = minutosDeHhMm(dto.hora);
        const l = minutosDeHhMm(j.entradaHasta);
        clasificacionBase = h !== null && l !== null && h > l ? 'RETARDO' : 'ENTRADA';
      }
    }

    const zona = zonaEscolar();
    const minutosDelDia = minutosDeHhMm(dto.hora) ?? 0;
    const ocurrioEn = new Date(inicioDelDiaEnZona(dto.fecha, zona).getTime() + minutosDelDia * 60_000);
    const paso = await this.orquestacion.construirPaso(
      {
        tenantId,
        personaId: dto.personaId ?? '(simulado)',
        tipoPersona,
        nivel: nivel ?? null,
        grupoId: grupoId ?? null,
        puertaId: dto.puertaId ?? null,
        sentido: dto.sentido,
        ocurrioEn,
        clasificacionBase,
        entradaHasta,
      },
      zona,
    );

    const filas = await this.prisma.reglaAcceso.findMany({
      where: { tenantId, ...(dto.incluirInactivas ? {} : { activa: true }) },
    });
    const reglas = filas.map((f) =>
      dto.incluirInactivas ? { ...reglaDesdeFila(f), activa: true } : reglaDesdeFila(f),
    );
    if (dto.borrador) {
      const b = { ...VACIA, ...definidos(dto.borrador), id: '(borrador)' } as ReglaAcceso;
      if (!b.nombre) b.nombre = 'Regla sin guardar';
      const errores = validarRegla(b);
      if (errores.length) throw new BadRequestException({ message: 'La regla no es válida.', errores });
      reglas.push({ ...b, activa: true });
    }

    return {
      paso: { ...paso, personaNombre, tipoPersona },
      dictamen: orquestarPaso(paso, reglas),
    };
  }

  // ── Internos ────────────────────────────────────────────────────────────

  private async buscar(tenantId: string, id: string): Promise<ReglaFila> {
    const r = await this.prisma.reglaAcceso.findFirst({ where: { id, tenantId } });
    if (!r) throw new NotFoundException('Esa regla no existe en este plantel.');
    return r;
  }

  private validar(regla: Partial<ReglaAcceso>) {
    const errores = validarRegla(regla);
    if (errores.length) {
      throw new BadRequestException({ message: errores[0], errores });
    }
  }

  /**
   * Que los ids del ámbito sean de este plantel. Sin esto, un id de otro
   * colegio en `personaIds` no haría daño —nunca coincidiría— pero el panel
   * enseñaría un permiso para alguien que no existe aquí.
   */
  private async validarReferencias(tenantId: string, r: Partial<ReglaAcceso>) {
    const contar = async (
      ids: string[] | undefined,
      fn: (ids: string[]) => Promise<number>,
      que: string,
    ) => {
      const unicos = [...new Set(ids ?? [])];
      if (unicos.length === 0) return;
      if ((await fn(unicos)) !== unicos.length) {
        throw new BadRequestException(`Hay ${que} que no son de este plantel.`);
      }
    };
    await contar(r.personaIds, (ids) => this.prisma.persona.count({ where: { tenantId, id: { in: ids } } }), 'personas');
    await contar(r.grupoIds, (ids) => this.prisma.grupoEscolar.count({ where: { tenantId, id: { in: ids } } }), 'grupos');
    await contar(
      r.puertaIds,
      (ids) => this.prisma.puerta.count({ where: { id: { in: ids }, sitio: { tenantId } } }),
      'puertas',
    );
  }

  private columnas(r: Omit<ReglaAcceso, 'id'>): Omit<Prisma.ReglaAccesoUncheckedCreateInput, 'tenantId'> {
    return {
      nombre: r.nombre.trim(),
      activa: r.activa,
      prioridad: r.prioridad,
      efecto: r.efecto,
      tiposPersona: r.tiposPersona,
      niveles: r.niveles,
      grupoIds: [...new Set(r.grupoIds)],
      personaIds: [...new Set(r.personaIds)],
      puertaIds: [...new Set(r.puertaIds)],
      sentido: r.sentido,
      diasSemana: [...new Set(r.diasSemana)].sort(),
      horaDesde: r.horaDesde || null,
      horaHasta: r.horaHasta || null,
      vigenteDesde: r.vigenteDesde || null,
      vigenteHasta: r.vigenteHasta || null,
      calendario: r.calendario,
      toleranciaMin: r.efecto === 'TOLERANCIA_ENTRADA' ? r.toleranciaMin : null,
      severidad: r.severidad,
      mensaje: r.mensaje?.trim() || null,
    };
  }
}
