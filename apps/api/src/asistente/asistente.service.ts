import { BadRequestException, Injectable } from '@nestjs/common';
import { TipoPersona, type NivelEscolar, type RolUsuario } from '@prisma/client';
import {
  armarEstructura,
  calendarioDeNivel,
  calendariosDeNiveles,
  type AjusteDeGrado,
  type Calendario,
  type NivelElegido,
} from '@escuela/dominio';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AccesoService } from '../auth/acceso.service';
import { ROLES_DEL_PERSONAL } from '../auth/roles';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import {
  ENCABEZADO_ALUMNOS,
  ENCABEZADO_PERSONAL,
  claveDePlan,
  horasPorDocente,
  leerAlumnos,
  leerPersonal,
  type RenglonDeAlumno,
  type RenglonDePersonal,
} from './dominio';
import { ErrorDeXlsx, escribirXlsx, leerXlsx } from './xlsx';
import { generarCargosDeInscripcion } from '../escuela/plan-cobro.service';
import { aplicarGrupoFijo } from '../escuela/inscripcion-seccion';
import { asegurarCicloDeCalendario, dondeCicloVigente, ORDEN_CICLO_VIGENTE } from '../escuela/ciclo-vigente';

/** Lo que llega de multer. */
export interface ArchivoDeExcel {
  buffer: Buffer;
  originalname?: string;
  size?: number;
}

type EstadoDeRenglon = 'nuevo' | 'existente' | 'error';

const NIVELES: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'];
const MATERIAS_POR_GRADO_MAX = 30;
const HORAS_MATERIA_MAX = 40;

/**
 * Asistente de estructura (alta sin código, bloque 2, 07-12-2026): la escuela arma sus grupos, su plan de materias,
 * su personal, la carga académica y su padrón de alumnos y familias sin escribir código ni capturar uno por uno.
 * Todo es idempotente: volver a correr un paso no duplica nada.
 */
@Injectable()
export class AsistenteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: AccesoService,
  ) {}

  /* ── Comunes ─────────────────────────────────────────────────────────── */

  /** El ciclo vigente del calendario del nivel; sin nivel, el principal (el escolar, o el único que haya). */
  private async cicloVigente(tenantId: string, nivel?: string | null) {
    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(tenantId, nivel),
      orderBy: ORDEN_CICLO_VIGENTE,
      select: { id: true, nombre: true, inicia: true, calendario: true },
    });
    if (!ciclo) throw new BadRequestException('La escuela no tiene un ciclo vigente: crea el ciclo primero.');
    return ciclo;
  }

  /** Todos los ciclos vigentes del plantel (uno por calendario), el principal primero. */
  private async ciclosVigentes(tenantId: string) {
    return this.prisma.cicloEscolar.findMany({
      where: dondeCicloVigente(tenantId),
      orderBy: ORDEN_CICLO_VIGENTE,
      select: { id: true, nombre: true, inicia: true, calendario: true },
    });
  }

  /** El ciclo anterior del mismo calendario: la universidad copia de la universidad, no del ciclo SEP. */
  private async cicloAnterior(tenantId: string, vigente: { id: string; inicia: Date; calendario: Calendario }) {
    return this.prisma.cicloEscolar.findFirst({
      where: { tenantId, calendario: vigente.calendario, id: { not: vigente.id }, inicia: { lt: vigente.inicia } },
      orderBy: { inicia: 'desc' },
      select: { id: true, nombre: true },
    });
  }

  private leer(archivo: ArchivoDeExcel | undefined): string[][] {
    if (!archivo?.buffer?.length) throw new BadRequestException('Sube el archivo de Excel (.xlsx).');
    try {
      return leerXlsx(archivo.buffer);
    } catch (e) {
      if (e instanceof ErrorDeXlsx) throw new BadRequestException(e.message);
      throw e;
    }
  }

  /** Lo que el alta mide de este asistente: cuánto hay hecho de cada paso nuevo. */
  async estado(tenantId: string) {
    const vigentes = await this.ciclosVigentes(tenantId);
    const ciclo = vigentes[0] ? { id: vigentes[0].id, nombre: vigentes[0].nombre } : null;
    // Lo hecho se cuenta en todos los calendarios: los grupos de universidad viven en su propio ciclo.
    const enVigentes = { in: vigentes.map((c) => c.id) };
    const niveles = await this.prisma.nivelDeEscuela.findMany({
      where: { tenantId },
      select: { nivel: true, grados: true },
    });
    const [grupos, materias, cursos, conTitular] = ciclo
      ? await Promise.all([
          this.prisma.grupoEscolar.findMany({
            where: { tenantId, cicloId: enVigentes, archivadoEn: null },
            select: { id: true, nivel: true, grado: true },
          }),
          this.prisma.materiaDeGrado.findMany({
            where: { tenantId, activa: true },
            select: { nivel: true, grado: true },
          }),
          this.prisma.curso.count({ where: { tenantId, grupo: { cicloId: enVigentes } } }),
          this.prisma.curso.count({
            where: {
              tenantId,
              grupo: { cicloId: enVigentes },
              docentes: { some: { papel: 'TITULAR', hasta: null } },
            },
          }),
        ])
      : [[], [], 0, 0];
    // Celdas de la carga: cada grupo por cada materia activa de su grado.
    const porGrado = new Map<string, number>();
    for (const m of materias) porGrado.set(`${m.nivel}|${m.grado}`, (porGrado.get(`${m.nivel}|${m.grado}`) ?? 0) + 1);
    const celdas = grupos.reduce((s, g) => s + (g.grado ? (porGrado.get(`${g.nivel}|${g.grado}`) ?? 0) : 0), 0);
    const [personal, alumnos] = await Promise.all([
      this.prisma.usuario.count({
        where: {
          tenantId,
          activo: true,
          tutorId: null,
          alumnoId: null,
          rol: { in: ROLES_DEL_PERSONAL.filter((r) => r !== 'SUPER_ADMIN' && r !== 'ADMIN') },
        },
      }),
      this.prisma.alumno.count({ where: { tenantId, activo: true } }),
    ]);
    // Paso «Cobro» (bloque 4): planes del ciclo con precio y cargos que ya nacieron de ellos.
    const [planesConPrecio, cargosDelPlan] = ciclo
      ? await Promise.all([
          this.prisma.planCobro.count({
            where: { tenantId, cicloId: enVigentes, OR: [{ inscripcionCentavos: { gt: 0 } }, { colegiaturaCentavos: { gt: 0 } }] },
          }),
          this.prisma.cargoFamilia.count({ where: { tenantId, cicloId: enVigentes, planCobroId: { not: null } } }),
        ])
      : [0, 0];
    return {
      ciclo,
      niveles: niveles.length,
      grupos: grupos.length,
      materiasDeGrado: materias.length,
      carga: { celdas, cursos, conTitular },
      personal,
      alumnos,
      cobro: { planesConPrecio, cargos: cargosDelPlan },
    };
  }

  /* ── 1. Estructura ───────────────────────────────────────────────────── */

  private planear(niveles: unknown) {
    if (!Array.isArray(niveles) || !niveles.length) {
      throw new BadRequestException('Elige al menos un nivel con sus grados.');
    }
    const r = armarEstructura('MIXTA', niveles as NivelElegido[]);
    if (!r.ok) throw new BadRequestException(r.mensaje);
    return r.valor;
  }

  /** «Se crearán N grupos»: lo que crearía la tabla, sin escribir; dice cuáles ya existen. */
  async vistaPreviaEstructura(tenantId: string, dto: { niveles?: unknown }) {
    const ciclo = await this.cicloVigente(tenantId);
    const e = this.planear(dto?.niveles);
    // Cada grupo nace en el ciclo de su calendario: se compara contra los grupos de todos los vigentes.
    const existentes = new Set(
      (
        await this.prisma.grupoEscolar.findMany({
          where: { tenantId, ciclo: { vigente: true } },
          select: { nombre: true, ciclo: { select: { calendario: true } } },
        })
      ).map((g) => `${g.ciclo.calendario}|${g.nombre}`),
    );
    const grupos = e.grupos.map((g) => ({
      ...g,
      existe: existentes.has(`${calendarioDeNivel(g.nivel)}|${g.nombre}`),
    }));
    return {
      ciclo: { id: ciclo.id, nombre: ciclo.nombre },
      nuevos: grupos.filter((g) => !g.existe).length,
      existentes: grupos.filter((g) => g.existe).length,
      niveles: e.niveles.map((n) => ({
        nivel: n.nivel,
        grados: n.grados,
        turno: n.turno,
        grupos: grupos.filter((g) => g.nivel === n.nivel),
      })),
    };
  }

  async crearEstructura(tenantId: string, dto: { niveles?: unknown; confirmar?: unknown }) {
    if (dto?.confirmar !== true) {
      throw new BadRequestException('Revisa la vista previa y confirma para crear los grupos.');
    }
    const ciclo = await this.cicloVigente(tenantId);
    const e = this.planear(dto.niveles);
    const r = await this.prisma.$transaction(async (tx) => {
      // Un ciclo por calendario: si la escuela abre universidad aquí, su ciclo nace con las fechas del principal.
      const cicloDe = new Map<Calendario, string>();
      for (const cal of calendariosDeNiveles(e.grupos.map((g) => g.nivel))) {
        cicloDe.set(cal, (await asegurarCicloDeCalendario(tx, tenantId, cal)).id);
      }
      for (const n of e.niveles) {
        await tx.nivelDeEscuela.upsert({
          where: { tenantId_nivel: { tenantId, nivel: n.nivel } },
          create: {
            tenantId,
            nivel: n.nivel,
            organizacion: n.organizacion,
            periodicidad: n.periodicidad,
            grados: n.grados,
            turno: n.turno,
          },
          update: { grados: n.grados, turno: n.turno },
        });
      }
      // `skipDuplicates` sobre (ciclo, nombre): volver a correr el paso no duplica ni toca los que ya existen.
      return tx.grupoEscolar.createMany({
        data: e.grupos.map((g) => ({
          tenantId,
          cicloId: cicloDe.get(calendarioDeNivel(g.nivel)) ?? ciclo.id,
          nombre: g.nombre,
          nivel: g.nivel,
          grado: g.grado,
          letra: g.letra,
          cupo: g.cupo,
        })),
        skipDuplicates: true,
      });
    });
    return { ciclo: ciclo.nombre, creados: r.count, yaExistian: e.grupos.length - r.count };
  }

  /** La tabla del ciclo anterior (grados, letras y cupo por grado), para copiarla al vigente. No escribe. */
  async estructuraDelCicloAnterior(tenantId: string) {
    // Cada calendario copia de su propio ciclo anterior; el nombre que se muestra es el del principal.
    const vigentes = await this.ciclosVigentes(tenantId);
    if (!vigentes.length) await this.cicloVigente(tenantId);
    let nombre: string | null = null;
    const niveles: NivelElegido[] = [];
    for (const vigente of vigentes) {
      const anterior = await this.cicloAnterior(tenantId, vigente);
      if (!anterior) continue;
      nombre ??= anterior.nombre;
      niveles.push(...(await this.estructuraDelCiclo(tenantId, anterior.id)));
    }
    if (!nombre) return { ciclo: null, niveles: [] };
    niveles.sort((a, b) => NIVELES.indexOf(a.nivel as NivelEscolar) - NIVELES.indexOf(b.nivel as NivelEscolar));
    return { ciclo: nombre, niveles };
  }

  /**
   * La tabla del ciclo vigente tal como está hoy, para abrir el paso con lo que ya hay. Un nivel sin grupos todavía
   * sale con sus grados y una letra.
   */
  async estructuraActual(tenantId: string) {
    const vigente = await this.cicloVigente(tenantId);
    const niveles: NivelElegido[] = [];
    for (const c of await this.ciclosVigentes(tenantId)) niveles.push(...(await this.estructuraDelCiclo(tenantId, c.id)));
    const sinGrupos = (
      await this.prisma.nivelDeEscuela.findMany({
        where: { tenantId },
        select: { nivel: true, grados: true, turno: true },
      })
    ).filter((n) => !niveles.some((x) => x.nivel === n.nivel));
    for (const n of sinGrupos) {
      niveles.push({ nivel: n.nivel, grados: n.grados, gruposPorGrado: 1, cupo: null, turno: n.turno, porGrado: null });
    }
    niveles.sort((a, b) => NIVELES.indexOf(a.nivel as NivelEscolar) - NIVELES.indexOf(b.nivel as NivelEscolar));
    return { ciclo: vigente.nombre, niveles };
  }

  /** Grados, letras y cupo por grado de los grupos de un ciclo, en la forma que entiende `armarEstructura`. */
  private async estructuraDelCiclo(tenantId: string, cicloId: string): Promise<NivelElegido[]> {
    const [grupos, delNivel] = await Promise.all([
      this.prisma.grupoEscolar.findMany({
        where: { tenantId, cicloId, grado: { not: null }, archivadoEn: null },
        select: { nivel: true, grado: true, letra: true, cupo: true },
      }),
      this.prisma.nivelDeEscuela.findMany({ where: { tenantId }, select: { nivel: true, turno: true } }),
    ]);
    const turnos = new Map(delNivel.map((n) => [n.nivel, n.turno]));
    const niveles: NivelElegido[] = [];
    for (const nivel of NIVELES) {
      const suyos = grupos.filter((g) => g.nivel === nivel);
      if (!suyos.length) continue;
      const grados = Math.max(...suyos.map((g) => g.grado ?? 0));
      const porGrado: AjusteDeGrado[] = [];
      for (let g = 1; g <= grados; g++) {
        const delGrado = suyos.filter((x) => x.grado === g);
        const cupos = delGrado.map((x) => x.cupo).filter((c): c is number => c !== null);
        porGrado.push({
          grado: g,
          gruposPorGrado: Math.max(1, delGrado.length),
          cupo: cupos.length ? Math.max(...cupos) : null,
        });
      }
      niveles.push({ nivel, grados, gruposPorGrado: 1, cupo: null, turno: turnos.get(nivel) ?? null, porGrado });
    }
    return niveles;
  }

  /* ── 2. Materias por grado ───────────────────────────────────────────── */

  /** El plan de la escuela por nivel y grado. Si un grado no tiene plan guardado, propone el de la SEP. */
  async materias(tenantId: string) {
    const niveles = await this.prisma.nivelDeEscuela.findMany({
      where: { tenantId },
      select: { nivel: true, grados: true },
    });
    const ordenados = NIVELES.filter((n) => niveles.some((x) => x.nivel === n)).map((n) =>
      niveles.find((x) => x.nivel === n)!,
    );
    const guardadas = await this.prisma.materiaDeGrado.findMany({
      where: { tenantId },
      select: {
        nivel: true,
        grado: true,
        horasSemana: true,
        activa: true,
        materia: { select: { id: true, nombre: true } },
      },
      orderBy: { materia: { nombre: 'asc' } },
    });
    // Los nombres SEP con los que el alta guarda las materias (con el nivel si dos niveles la comparten).
    const sep = ordenados.length
      ? armarEstructura(
          'MIXTA',
          ordenados.map((n) => ({ nivel: n.nivel, grados: n.grados })),
        )
      : null;
    const sepMaterias = sep?.ok ? sep.valor.materias : [];
    return {
      niveles: ordenados.map((n) => ({
        nivel: n.nivel,
        grados: Array.from({ length: n.grados }, (_v, i) => i + 1).map((grado) => {
          const delGrado = guardadas.filter((m) => m.nivel === n.nivel && m.grado === grado);
          if (delGrado.length) {
            return {
              grado,
              propuesto: false,
              materias: delGrado.map((m) => ({
                materiaId: m.materia.id,
                nombre: m.materia.nombre,
                horasSemana: m.horasSemana,
                activa: m.activa,
              })),
            };
          }
          return {
            grado,
            propuesto: true,
            materias: sepMaterias
              .filter((m) => m.nivel === n.nivel && m.grados.includes(grado))
              .map((m) => ({ materiaId: null, nombre: m.nombre, horasSemana: null, activa: true })),
          };
        }),
      })),
    };
  }

  /** Guarda el plan de un nivel: crea las materias que falten y apaga (sin borrar) las que se quitaron. */
  async guardarMaterias(
    tenantId: string,
    dto: {
      nivel?: string;
      grados?: Array<{
        grado?: number;
        materias?: Array<{ nombre?: string; horasSemana?: number | null; activa?: boolean }>;
      }>;
    },
  ) {
    const nivel = dto?.nivel as NivelEscolar;
    const suyo = await this.prisma.nivelDeEscuela.findFirst({ where: { tenantId, nivel }, select: { grados: true } });
    if (!suyo) throw new BadRequestException('Ese nivel no está en la estructura de la escuela.');
    if (!Array.isArray(dto.grados) || !dto.grados.length)
      throw new BadRequestException('Manda las materias de cada grado.');
    const plan: Array<{ grado: number; nombre: string; horasSemana: number | null; activa: boolean }> = [];
    const gradosVistos = new Set<number>();
    for (const g of dto.grados) {
      const grado = Number(g?.grado);
      if (!Number.isInteger(grado) || grado < 1 || grado > suyo.grados) {
        throw new BadRequestException(`El grado ${g?.grado} no existe en ${nivel.toLowerCase()}.`);
      }
      if (gradosVistos.has(grado)) throw new BadRequestException(`El grado ${grado} viene dos veces.`);
      gradosVistos.add(grado);
      const materias = Array.isArray(g.materias) ? g.materias : [];
      if (materias.length > MATERIAS_POR_GRADO_MAX) {
        throw new BadRequestException(`Un grado lleva como máximo ${MATERIAS_POR_GRADO_MAX} materias.`);
      }
      const nombres = new Set<string>();
      for (const m of materias) {
        const nombre = String(m?.nombre ?? '')
          .trim()
          .replace(/\s+/g, ' ');
        if (nombre.length < 2 || nombre.length > 80) {
          throw new BadRequestException(`El nombre de cada materia va de 2 a 80 letras (grado ${grado}).`);
        }
        const clave = nombre.toLowerCase();
        if (nombres.has(clave)) throw new BadRequestException(`«${nombre}» se repite en el grado ${grado}.`);
        nombres.add(clave);
        const h = m.horasSemana;
        if (h !== null && h !== undefined && (!Number.isInteger(h) || h < 0 || h > HORAS_MATERIA_MAX)) {
          throw new BadRequestException(`Las horas por semana de «${nombre}» van de 0 a ${HORAS_MATERIA_MAX}.`);
        }
        plan.push({ grado, nombre, horasSemana: h ?? null, activa: m.activa !== false });
      }
    }
    const r = await this.prisma.$transaction(async (tx) => {
      const existentes = await tx.materia.findMany({ where: { tenantId }, select: { id: true, nombre: true } });
      const porNombre = new Map(existentes.map((m) => [m.nombre.toLowerCase(), m.id]));
      let materiasNuevas = 0;
      for (const nombre of [...new Set(plan.map((p) => p.nombre))]) {
        if (porNombre.has(nombre.toLowerCase())) continue;
        const creada = await tx.materia.create({ data: { tenantId, nombre, nivel }, select: { id: true } });
        porNombre.set(nombre.toLowerCase(), creada.id);
        materiasNuevas++;
      }
      for (const p of plan) {
        const materiaId = porNombre.get(p.nombre.toLowerCase())!;
        await tx.materiaDeGrado.upsert({
          where: { materiaId_nivel_grado: { materiaId, nivel, grado: p.grado } },
          create: { tenantId, materiaId, nivel, grado: p.grado, horasSemana: p.horasSemana, activa: p.activa },
          update: { horasSemana: p.horasSemana, activa: p.activa },
        });
      }
      // Lo que ya no viene en un grado mandado se apaga: sus cursos y calificaciones siguen intactos.
      const enviados = new Set(plan.map((p) => `${porNombre.get(p.nombre.toLowerCase())}|${p.grado}`));
      const delNivel = await tx.materiaDeGrado.findMany({
        where: { tenantId, nivel, grado: { in: [...gradosVistos] }, activa: true },
        select: { id: true, materiaId: true, grado: true },
      });
      const apagar = delNivel.filter((m) => !enviados.has(`${m.materiaId}|${m.grado}`)).map((m) => m.id);
      if (apagar.length) await tx.materiaDeGrado.updateMany({ where: { id: { in: apagar } }, data: { activa: false } });
      return { materiasNuevas, apagadas: apagar.length };
    });
    return { guardadas: plan.length, ...r };
  }

  /* ── 3. Personal desde Excel ─────────────────────────────────────────── */

  plantillaPersonal(): Buffer {
    return escribirXlsx({ nombre: 'Personal', filas: [ENCABEZADO_PERSONAL], anchos: [36, 34, 22, 24] });
  }

  async importarPersonal(
    tenantId: string,
    actor: UsuarioActual,
    archivo: ArchivoDeExcel | undefined,
    confirmar: boolean,
  ) {
    const lectura = leerPersonal(this.leer(archivo));
    if (lectura.error) throw new BadRequestException(lectura.error);
    const correos = lectura.renglones.filter((r) => !r.errores.length).map((r) => r.email);
    const cuentas = await this.prisma.usuario.findMany({
      where: { email: { in: correos } },
      select: { id: true, email: true, tenantId: true, rol: true, tutorId: true, alumnoId: true },
    });
    const porCorreo = new Map(cuentas.map((c) => [c.email.toLowerCase(), c]));
    const renglones = lectura.renglones.map((r) => {
      const errores = [...r.errores];
      let estado: EstadoDeRenglon = 'nuevo';
      const c = porCorreo.get(r.email);
      if (!errores.length && c) {
        if (c.tenantId !== tenantId) errores.push('Ese correo ya tiene cuenta en otra escuela de la plataforma.');
        else if (c.tutorId || c.alumnoId || !ROLES_DEL_PERSONAL.includes(c.rol)) {
          errores.push('Ese correo es de una cuenta de familia o de alumno: usa otro correo.');
        } else estado = 'existente';
      }
      if (errores.length) estado = 'error';
      return { ...r, estado, errores, usuarioId: estado === 'existente' ? c!.id : null };
    });
    const conteos = contar(renglones);
    if (!confirmar) return { confirmado: false, conteos, renglones: renglones.map(sinIdPersonal) };
    if (conteos.errores) {
      throw new BadRequestException(
        `Corrige ${conteos.errores === 1 ? 'el renglón' : `los ${conteos.errores} renglones`} con error y vuelve a subir el archivo.`,
      );
    }
    const nuevos = renglones.filter((r) => r.estado === 'nuevo');
    // Contraseña imposible: cada quien entra por su invitación, nunca con una clave que alguien conozca.
    const hashes = await Promise.all(nuevos.map(() => bcrypt.hash(randomBytes(32).toString('hex'), 10)));
    const creados = await this.prisma
      .$transaction(async (tx) => {
        const ids: string[] = [];
        for (const [i, r] of nuevos.entries()) {
          const u = await tx.usuario.create({
            data: {
              tenantId,
              nombre: r.nombre,
              email: r.email,
              rol: r.rol as RolUsuario,
              passwordHash: hashes[i]!,
              topeHorasSemana: r.topeHorasSemana,
            },
            select: { id: true },
          });
          ids.push(u.id);
        }
        for (const r of renglones.filter((x) => x.estado === 'existente' && x.topeHorasSemana !== null)) {
          await tx.usuario.update({ where: { id: r.usuarioId! }, data: { topeHorasSemana: r.topeHorasSemana } });
        }
        return ids;
      })
      .catch((e: unknown) => {
        if ((e as { code?: string })?.code === 'P2002') {
          throw new BadRequestException(
            'Alguien dio de alta uno de estos correos mientras tanto. Vuelve a subir el archivo.',
          );
        }
        throw e;
      });
    let enviadas = 0;
    const sinEnviar: string[] = [];
    for (const [i, id] of creados.entries()) {
      const r = await this.acceso
        .invitar(actor, tenantId, id)
        .catch((err: Error) => ({ enviado: false, motivo: err.message }));
      if (r.enviado) enviadas++;
      else sinEnviar.push(nuevos[i]!.email);
    }
    return {
      confirmado: true,
      conteos,
      creados: creados.length,
      invitaciones: { enviadas, sinEnviar },
      renglones: renglones.map(sinIdPersonal),
    };
  }

  /* ── 4. Carga académica ──────────────────────────────────────────────── */

  private async docentesDelPlantel(tenantId: string) {
    return this.prisma.usuario.findMany({
      where: {
        tenantId,
        activo: true,
        rol: { in: [...ROLES_DEL_PERSONAL].filter((r) => r !== 'SUPER_ADMIN') },
        tutorId: null,
        alumnoId: null,
      },
      select: { id: true, nombre: true, rol: true, topeHorasSemana: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /** Horas que ya da cada docente en el ciclo vigente (todas sus clases titulares, de todos los niveles). */
  private async horasActuales(tenantId: string, plan: Map<string, number | null>) {
    // De todos los ciclos vigentes: quien da clase en prepa y en universidad suma las dos cargas.
    const titulares = await this.prisma.docenteCurso.findMany({
      where: {
        tenantId,
        papel: 'TITULAR',
        hasta: null,
        curso: { grupo: { ciclo: { vigente: true } }, materiaId: { not: null } },
      },
      select: {
        usuarioId: true,
        cursoId: true,
        curso: { select: { materiaId: true, grupo: { select: { nivel: true, grado: true } } } },
      },
    });
    return {
      titulares,
      horas: horasPorDocente(
        titulares
          // Bloque 3: solo las clases de un grupo cuentan para las horas por grado (una sección abierta no tiene grado).
          .flatMap((t) =>
            t.curso.grupo?.grado
              ? [{ usuarioId: t.usuarioId, materiaId: t.curso.materiaId!, nivel: t.curso.grupo.nivel, grado: t.curso.grupo.grado }]
              : [],
          ),
        plan,
      ),
    };
  }

  private async planDeHoras(tenantId: string) {
    const filas = await this.prisma.materiaDeGrado.findMany({
      where: { tenantId, activa: true },
      select: { materiaId: true, nivel: true, grado: true, horasSemana: true },
    });
    return new Map(filas.map((f) => [claveDePlan(f.materiaId, f.nivel, f.grado), f.horasSemana]));
  }

  /** La tabla grupos × materias de un nivel, con el docente titular de cada celda y las horas de cada docente. */
  async carga(tenantId: string, nivelTexto: string) {
    const nivel = nivelTexto as NivelEscolar;
    if (!NIVELES.includes(nivel)) throw new BadRequestException('Elige un nivel.');
    const ciclo = await this.cicloVigente(tenantId, nivel);
    const [grupos, materias, plan, docentes] = await Promise.all([
      this.prisma.grupoEscolar.findMany({
        where: { tenantId, cicloId: ciclo.id, nivel, archivadoEn: null, grado: { not: null } },
        select: { id: true, nombre: true, grado: true, letra: true },
        orderBy: [{ grado: 'asc' }, { letra: 'asc' }],
      }),
      this.prisma.materiaDeGrado.findMany({
        where: { tenantId, nivel, activa: true },
        select: { grado: true, horasSemana: true, materia: { select: { id: true, nombre: true } } },
        orderBy: { materia: { nombre: 'asc' } },
      }),
      this.planDeHoras(tenantId),
      this.docentesDelPlantel(tenantId),
    ]);
    const { horas } = await this.horasActuales(tenantId, plan);
    const cursos = await this.prisma.curso.findMany({
      where: { tenantId, grupoId: { in: grupos.map((g) => g.id) }, materiaId: { not: null } },
      select: {
        id: true,
        grupoId: true,
        materiaId: true,
        docentes: { where: { papel: 'TITULAR', hasta: null }, select: { usuarioId: true }, take: 1 },
      },
      orderBy: { id: 'asc' },
    });
    const materiasPorGrado: Record<
      number,
      Array<{ materiaId: string; nombre: string; horasSemana: number | null }>
    > = {};
    for (const m of materias) {
      (materiasPorGrado[m.grado] ??= []).push({
        materiaId: m.materia.id,
        nombre: m.materia.nombre,
        horasSemana: m.horasSemana,
      });
    }
    const vistos = new Set<string>();
    const celdas = cursos
      .filter((c) => {
        const k = `${c.grupoId}|${c.materiaId}`;
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      })
      .map((c) => ({
        grupoId: c.grupoId,
        materiaId: c.materiaId!,
        cursoId: c.id,
        usuarioId: c.docentes[0]?.usuarioId ?? null,
      }));
    return {
      ciclo: ciclo.nombre,
      nivel,
      grupos,
      materiasPorGrado,
      celdas,
      docentes: docentes.map((d) => ({
        id: d.id,
        nombre: d.nombre,
        rol: d.rol,
        topeHorasSemana: d.topeHorasSemana,
        horas: horas.get(d.id) ?? 0,
      })),
    };
  }

  /**
   * Guarda la carga de un nivel: un curso por grupo y materia (si ya existe se reusa) con su docente titular.
   * Cambiar al titular cierra la titularidad anterior (queda su historia). Pasarse del tope solo avisa.
   */
  async guardarCarga(
    tenantId: string,
    dto: { nivel?: string; celdas?: Array<{ grupoId?: string; materiaId?: string; usuarioId?: string | null }> },
  ) {
    const nivel = dto?.nivel as NivelEscolar;
    if (!NIVELES.includes(nivel)) throw new BadRequestException('Elige un nivel.');
    if (!Array.isArray(dto.celdas) || !dto.celdas.length) throw new BadRequestException('No hay celdas que guardar.');
    if (dto.celdas.length > 3000) throw new BadRequestException('Son demasiadas celdas para un solo guardado.');
    const ciclo = await this.cicloVigente(tenantId, nivel);
    const [grupos, materias, docentes] = await Promise.all([
      this.prisma.grupoEscolar.findMany({
        where: { tenantId, cicloId: ciclo.id, nivel, archivadoEn: null },
        select: { id: true, nombre: true, grado: true },
      }),
      this.prisma.materiaDeGrado.findMany({
        where: { tenantId, nivel, activa: true },
        select: { grado: true, materia: { select: { id: true, nombre: true } } },
      }),
      this.docentesDelPlantel(tenantId),
    ]);
    const grupoPorId = new Map(grupos.map((g) => [g.id, g]));
    const materiaDelGrado = new Map(materias.map((m) => [`${m.materia.id}|${m.grado}`, m.materia]));
    const docentePorId = new Map(docentes.map((d) => [d.id, d]));
    const celdas: Array<{ grupoId: string; materiaId: string; nombre: string; usuarioId: string }> = [];
    const vistas = new Set<string>();
    for (const c of dto.celdas) {
      if (!c?.usuarioId) continue; // Celda vacía: no se toca (quitar a un titular se hace en el curso).
      const g = grupoPorId.get(String(c.grupoId));
      if (!g) throw new BadRequestException('Hay un grupo que no es de este nivel en el ciclo vigente.');
      const m = materiaDelGrado.get(`${c.materiaId}|${g.grado}`);
      if (!m) throw new BadRequestException(`Hay una materia que no está en el plan de ${g.nombre}.`);
      if (!docentePorId.has(c.usuarioId))
        throw new BadRequestException('Hay un docente que no es del personal activo.');
      const k = `${g.id}|${m.id}`;
      if (vistas.has(k)) throw new BadRequestException(`${m.nombre} de ${g.nombre} viene dos veces.`);
      vistas.add(k);
      celdas.push({ grupoId: g.id, materiaId: m.id, nombre: m.nombre, usuarioId: c.usuarioId });
    }
    const r = await this.prisma.$transaction(
      async (tx) => {
        const existentes = await tx.curso.findMany({
          where: { tenantId, grupoId: { in: [...new Set(celdas.map((c) => c.grupoId))] }, materiaId: { not: null } },
          select: {
            id: true,
            grupoId: true,
            materiaId: true,
            docentes: { where: { papel: 'TITULAR' }, select: { id: true, usuarioId: true, hasta: true } },
          },
          orderBy: { id: 'asc' },
        });
        const porCelda = new Map<string, (typeof existentes)[number]>();
        for (const c of existentes)
          if (!porCelda.has(`${c.grupoId}|${c.materiaId}`)) porCelda.set(`${c.grupoId}|${c.materiaId}`, c);
        let cursosCreados = 0;
        const gruposConClaseNueva = new Set<string>();
        let asignados = 0;
        let sinCambio = 0;
        const ahora = new Date();
        for (const c of celdas) {
          const curso = porCelda.get(`${c.grupoId}|${c.materiaId}`);
          if (!curso) {
            const nuevo = await tx.curso.create({
              data: {
                tenantId,
                grupoId: c.grupoId,
                materiaId: c.materiaId,
                nombre: c.nombre,
                docenteUsuarioId: c.usuarioId,
              },
              select: { id: true },
            });
            await tx.docenteCurso.create({
              data: { tenantId, cursoId: nuevo.id, usuarioId: c.usuarioId, papel: 'TITULAR' },
            });
            gruposConClaseNueva.add(c.grupoId);
            cursosCreados++;
            asignados++;
            continue;
          }
          const activos = curso.docentes.filter((d) => d.hasta === null);
          if (activos.length === 1 && activos[0]!.usuarioId === c.usuarioId) {
            sinCambio++;
            continue;
          }
          const otros = activos.filter((d) => d.usuarioId !== c.usuarioId).map((d) => d.id);
          if (otros.length) await tx.docenteCurso.updateMany({ where: { id: { in: otros } }, data: { hasta: ahora } });
          const previo = curso.docentes.find((d) => d.usuarioId === c.usuarioId);
          if (previo) {
            if (previo.hasta !== null)
              await tx.docenteCurso.update({ where: { id: previo.id }, data: { hasta: null, desde: ahora } });
          } else {
            await tx.docenteCurso.create({
              data: { tenantId, cursoId: curso.id, usuarioId: c.usuarioId, papel: 'TITULAR' },
            });
          }
          await tx.curso.update({ where: { id: curso.id }, data: { docenteUsuarioId: c.usuarioId } });
          asignados++;
        }
        // Bloque 3: una clase nueva inscribe a todo su grupo (regla de grupo fijo), en la misma transacción.
        if (gruposConClaseNueva.size) {
          const alumnos = await tx.alumno.findMany({
            where: { tenantId, activo: true, grupoId: { in: [...gruposConClaseNueva] } },
            select: { id: true },
          });
          await aplicarGrupoFijo(
            tx,
            tenantId,
            alumnos.map((a) => a.id),
            ahora,
          );
        }
        return { cursosCreados, asignados, sinCambio };
      },
      { timeout: 60_000 },
    );
    const plan = await this.planDeHoras(tenantId);
    const { horas } = await this.horasActuales(tenantId, plan);
    const avisos = docentes
      .filter((d) => d.topeHorasSemana !== null && (horas.get(d.id) ?? 0) > d.topeHorasSemana)
      .map((d) => ({ usuarioId: d.id, nombre: d.nombre, horas: horas.get(d.id) ?? 0, tope: d.topeHorasSemana! }));
    return { ...r, avisos };
  }

  /** Propone la carga del ciclo anterior en los grupos del vigente con el mismo grado y letra. No escribe. */
  async cargaDelCicloAnterior(tenantId: string, nivelTexto: string) {
    const nivel = nivelTexto as NivelEscolar;
    if (!NIVELES.includes(nivel)) throw new BadRequestException('Elige un nivel.');
    const vigente = await this.cicloVigente(tenantId, nivel);
    const anterior = await this.cicloAnterior(tenantId, vigente);
    if (!anterior) return { ciclo: null, celdas: [] };
    const [ahora, antes, docentes] = await Promise.all([
      this.prisma.grupoEscolar.findMany({
        where: { tenantId, cicloId: vigente.id, nivel, archivadoEn: null },
        select: { id: true, grado: true, letra: true },
      }),
      this.prisma.curso.findMany({
        where: { tenantId, materiaId: { not: null }, grupo: { cicloId: anterior.id, nivel } },
        select: {
          materiaId: true,
          grupo: { select: { grado: true, letra: true } },
          docentes: {
            where: { papel: 'TITULAR' },
            select: { usuarioId: true, hasta: true },
            orderBy: { desde: 'desc' },
          },
        },
      }),
      this.docentesDelPlantel(tenantId),
    ]);
    const activos = new Set(docentes.map((d) => d.id));
    const grupoActual = new Map(ahora.map((g) => [`${g.grado}|${g.letra}`, g.id]));
    const celdas: Array<{ grupoId: string; materiaId: string; usuarioId: string }> = [];
    const vistas = new Set<string>();
    for (const c of antes) {
      if (!c.grupo) continue; // Bloque 3: una sección abierta no se copia por grado y letra.
      const grupoId = grupoActual.get(`${c.grupo.grado}|${c.grupo.letra}`);
      // El último titular que tuvo (aunque haya cerrado al terminar el ciclo), si sigue en el personal.
      const usuarioId = (c.docentes.find((d) => d.hasta === null) ?? c.docentes[0])?.usuarioId;
      if (!grupoId || !usuarioId || !activos.has(usuarioId)) continue;
      const k = `${grupoId}|${c.materiaId}`;
      if (vistas.has(k)) continue;
      vistas.add(k);
      celdas.push({ grupoId, materiaId: c.materiaId!, usuarioId });
    }
    return { ciclo: anterior.nombre, celdas };
  }

  /* ── 5. Alumnos y familias desde Excel ───────────────────────────────── */

  plantillaAlumnos(): Buffer {
    return escribirXlsx({
      nombre: 'Alumnos',
      filas: [ENCABEZADO_ALUMNOS],
      anchos: [20, 24, 22, 14, 8, 10, 30, 14, 30, 18],
    });
  }

  async importarAlumnos(tenantId: string, archivo: ArchivoDeExcel | undefined, confirmar: boolean) {
    const lectura = leerAlumnos(this.leer(archivo));
    if (lectura.error) throw new BadRequestException(lectura.error);
    const ciclo = await this.cicloVigente(tenantId);
    const [grupos, existentes, tutores] = await Promise.all([
      // Los grupos de todos los ciclos vigentes: un alumno de universidad entra al grupo del ciclo superior.
      this.prisma.grupoEscolar.findMany({
        where: { tenantId, ciclo: { vigente: true } },
        select: {
          id: true,
          nombre: true,
          nivel: true,
          grado: true,
          letra: true,
          cupo: true,
          archivadoEn: true,
          _count: { select: { alumnos: { where: { activo: true } } } },
        },
      }),
      this.prisma.alumno.findMany({
        where: { tenantId, curp: { in: lectura.renglones.map((r) => r.curp).filter(Boolean) } },
        select: { curp: true },
      }),
      this.prisma.tutor.findMany({
        where: { tenantId, email: { in: lectura.renglones.map((r) => r.correoTutor).filter(Boolean) } },
        select: { id: true, email: true, familiaId: true },
      }),
    ]);
    const grupoPorClave = new Map(
      grupos.filter((g) => g.grado).map((g) => [`${g.nivel}|${g.grado}|${g.letra ?? ''}`, g]),
    );
    const curpsExistentes = new Set(existentes.map((a) => a.curp));
    const tutorPorCorreo = new Map(tutores.map((t) => [t.email.toLowerCase(), t]));
    const ocupados = new Map(grupos.map((g) => [g.id, g._count.alumnos]));

    const renglones = lectura.renglones.map((r) => {
      const errores = [...r.errores];
      let estado: EstadoDeRenglon = 'nuevo';
      let grupo: (typeof grupos)[number] | null = null;
      if (!errores.length && curpsExistentes.has(r.curp)) estado = 'existente';
      if (!errores.length && estado === 'nuevo' && r.nivel && r.grado && (r.letra || r.nivel !== 'UNIVERSIDAD')) {
        grupo = grupoPorClave.get(`${r.nivel}|${r.grado}|${r.letra}`) ?? null;
        if (!grupo)
          errores.push(
            `No existe el grupo ${r.grado}.° ${r.letra} de ${r.nivel.toLowerCase()} en el ciclo ${ciclo.nombre}.`,
          );
        else if (grupo.archivadoEn) errores.push(`El grupo «${grupo.nombre}» está archivado.`);
        else if (grupo.cupo !== null) {
          const n = (ocupados.get(grupo.id) ?? 0) + 1;
          if (n > grupo.cupo) errores.push(`El grupo «${grupo.nombre}» se pasa de su cupo de ${grupo.cupo} alumnos.`);
          else ocupados.set(grupo.id, n);
        }
      }
      if (errores.length) estado = 'error';
      const tutor = r.correoTutor ? tutorPorCorreo.get(r.correoTutor) : undefined;
      return {
        ...r,
        estado,
        errores,
        grupoId: grupo?.id ?? null,
        grupo: grupo?.nombre ?? null,
        familiaExistente: Boolean(tutor),
      };
    });
    const conteos = contar(renglones);
    const nuevos = renglones.filter((r) => r.estado === 'nuevo');
    const correosNuevos = new Set(nuevos.map((r) => r.correoTutor).filter((c) => c && !tutorPorCorreo.has(c)));
    const resumen = { ...conteos, familiasNuevas: correosNuevos.size + nuevos.filter((r) => !r.correoTutor).length };
    if (!confirmar)
      return { confirmado: false, ciclo: ciclo.nombre, conteos: resumen, renglones: renglones.map(sinIdAlumno) };
    if (conteos.errores) {
      throw new BadRequestException(
        `Corrige ${conteos.errores === 1 ? 'el renglón' : `los ${conteos.errores} renglones`} con error y vuelve a subir el archivo.`,
      );
    }

    const creado = await this.prisma.$transaction(
      async (tx) => {
        const familiaDe = new Map<string, { familiaId: string; tutorId: string }>(
          [...tutorPorCorreo].map(([email, t]) => [email, { familiaId: t.familiaId, tutorId: t.id }]),
        );
        let familias = 0;
        let tutoresNuevos = 0;
        let relaciones = 0;
        const creados: string[] = [];
        for (const r of nuevos) {
          let destino = r.correoTutor ? familiaDe.get(r.correoTutor) : undefined;
          let familiaId = destino?.familiaId;
          if (!familiaId) {
            const primerApellido = r.apellidos.split(' ')[0] ?? r.apellidos;
            const familia = await tx.familia.create({
              data: { tenantId, nombre: `Familia ${primerApellido}`.slice(0, 120) },
              select: { id: true },
            });
            familiaId = familia.id;
            familias++;
            if (r.correoTutor) {
              // El tutor nace sin cuenta del portal: la escuela lo invita cuando quiera (Familias → Invitar).
              const tutor = await tx.tutor.create({
                data: { tenantId, familiaId, nombre: r.tutor, email: r.correoTutor, telefono: r.telefonoTutor || null },
                select: { id: true },
              });
              destino = { familiaId, tutorId: tutor.id };
              familiaDe.set(r.correoTutor, destino);
              tutoresNuevos++;
            }
          }
          const alumno = await tx.alumno.create({
            data: {
              tenant: { connect: { id: tenantId } },
              familia: { connect: { id: familiaId } },
              ...(r.grupoId ? { grupo: { connect: { id: r.grupoId } } } : {}),
              nivel: r.nivel!,
              curp: r.curp,
              credencialAlterna: r.nivel === 'PREESCOLAR',
              persona: {
                create: {
                  tenantId,
                  hctPersonId: `ae-${Date.now().toString(36)}${randomBytes(3).toString('hex')}`,
                  nombre: `${r.nombre} ${r.apellidos}`.slice(0, 120),
                  tipo: TipoPersona.ALUMNO,
                },
              },
            },
            select: { id: true },
          });
          creados.push(alumno.id);
          // Universidad: el alumno es mayor de edad y no lleva relación de tutela (igual que en el alta de uno).
          if (destino && r.nivel !== 'UNIVERSIDAD') {
            await tx.relacionTutorAlumno.create({
              data: { tutorId: destino.tutorId, alumnoId: alumno.id, parentesco: r.parentesco, puedeConsentir: true },
            });
            relaciones++;
          }
        }
        // Inscribirlos genera sus cargos del ciclo según el plan de su nivel (bloque 4), en esta misma transacción.
        // Bloque 3: cada alumno nuevo queda inscrito en las clases de su grupo; luego nacen sus cargos (bloque 4).
        await aplicarGrupoFijo(tx, tenantId, creados);
        const cobro = await generarCargosDeInscripcion(tx, tenantId, creados);
        return { alumnos: nuevos.length, familias, tutores: tutoresNuevos, relaciones, cargos: cobro.creados };
      },
      { timeout: 120_000 },
    );
    return {
      confirmado: true,
      ciclo: ciclo.nombre,
      conteos: resumen,
      creado,
      // Como en el alta de un alumno: ningún consentimiento se da por hecho. Cada tutor lo otorga desde su portal
      // contra el aviso de privacidad vigente (el rostro, el primero de todos).
      consentimientos: 'pendientes del tutor',
      renglones: renglones.map(sinIdAlumno),
    };
  }
}

function contar(renglones: Array<{ estado: EstadoDeRenglon }>) {
  return {
    total: renglones.length,
    nuevos: renglones.filter((r) => r.estado === 'nuevo').length,
    existentes: renglones.filter((r) => r.estado === 'existente').length,
    errores: renglones.filter((r) => r.estado === 'error').length,
  };
}

const sinIdPersonal = ({
  usuarioId: _u,
  ...r
}: RenglonDePersonal & { estado: EstadoDeRenglon; usuarioId: string | null }) => r;
const sinIdAlumno = ({
  grupoId: _g,
  ...r
}: RenglonDeAlumno & {
  estado: EstadoDeRenglon;
  grupoId: string | null;
  grupo: string | null;
  familiaExistente: boolean;
}) => r;
