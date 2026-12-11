import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL } from '@escuela/dominio';
import { PrismaService } from '../prisma/prisma.service';
import type { UsuarioActual } from '../auth/tipos';
import { alcanceDeLaDireccion, dondeAlumno, negarFueraDeAlcance } from './alcance-direccion';
import {
  esClavePeriodoCanonica,
  pesosEquitativos,
  promedioDePeriodo,
  promedioFinalPonderado,
  promedioParcialPonderado,
  puedeCapturarseEn,
  tramosDelCiclo,
  veredictoPesos,
  type PromedioFinal,
  type TramoDelCiclo,
  type VeredictoPesos,
} from './dominio/boleta';
import { dondeCicloVigente, ORDEN_CICLO_VIGENTE } from './ciclo-vigente';

// S3-ACADEMICO
const ROLES_GESTION = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);
/** Reabrir un periodo cerrado es de dirección. Un docente no se lo reabre solo. */
const ROLES_REABRIR = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

export interface PeriodoDeLista {
  id: string;
  nombre: string;
  orden: number;
  inicia: Date;
  termina: Date;
  peso: number;
  cerradoEn: Date | null;
  claveCanonica: boolean;
  boletas: number;
}

/**
 * Los periodos del ciclo, que es lo que faltaba para que un promedio se pueda
 * derivar en vez de teclearse.
 *
 * ── Qué hace el servidor cuando los pesos no suman 1 ──
 *
 * Ni lo impide en cada escritura ni lo normaliza en silencio:
 *
 * - **Impedirlo al guardar** haría imposible dar de alta el primero de tres
 *   trimestres, porque 0.333 no suma 1 y nunca lo sumará hasta que estén los
 *   tres. La coordinadora se quedaría sin poder empezar.
 * - **Normalizar en silencio** es peor: convierte «se me olvidó el tercer
 *   trimestre» en «los dos que puse valen la mitad cada uno», y la boleta sale
 *   mal sin que nadie vea nada raro. Eso es exactamente la hoja de cálculo que
 *   la plataforma viene a quitar, pero automatizada.
 *
 * Así que: se **avisa** en cada lectura y en cada escritura (`ponderacion` va
 * en toda respuesta), y se **niega la calificación final** mientras no cuadre
 * — ahí ya no es un aviso, es un número que miente. Normalizar existe, pero
 * como acción explícita que alguien pulsa y que queda en bitácora.
 */
@Injectable()
export class PeriodosService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Lectura ─────────────────────────────────────────────────────────────

  /**
   * Los periodos del ciclo. Los lee todo el que da clase o gobierna, pero una dirección con nivel o carrera
   * cuenta en `boletas` solo las de sus alumnos (decisión a, 05-12-2026): el calendario es el de todos y el
   * total de boletas del plantel no. Sin `quien` (llamadas internas) cuenta todas.
   */
  async listar(tenantId: string, cicloId: string, quien?: UsuarioActual) {
    await this.exigirCiclo(tenantId, cicloId);
    const alcance = quien ? await alcanceDeLaDireccion(this.prisma, tenantId, quien) : null;
    const boletas =
      alcance && alcance.tipo !== 'TODO' ? { where: { alumno: dondeAlumno(alcance) } } : true;
    const filas = await this.prisma.periodoEvaluacion.findMany({
      where: { tenantId, cicloId },
      orderBy: { orden: 'asc' },
      include: { _count: { select: { boletas } } },
    });
    const periodos = filas.map((p) => this.aVista(p));
    return { cicloId, periodos, ponderacion: this.ponderacion(periodos) };
  }

  /**
   * Resuelve la cadena de captura contra el catálogo. Es el punto por el que
   * pasan `calificaciones.upsert` y la publicación de boletas.
   */
  async porNombre(tenantId: string, cicloId: string, nombre: string) {
    return this.prisma.periodoEvaluacion.findFirst({
      where: { tenantId, cicloId, nombre: nombre.trim() },
    });
  }

  /** El del ciclo vigente, que es contra el que se captura en el día a día. */
  async porNombreEnCicloVigente(tenantId: string, nombre: string, nivel?: string | null) {
    const ciclo = await this.prisma.cicloEscolar.findFirst({
      where: dondeCicloVigente(tenantId, nivel),
      orderBy: ORDEN_CICLO_VIGENTE,
    });
    if (!ciclo) return { ciclo: null, periodo: null };
    return { ciclo, periodo: await this.porNombre(tenantId, ciclo.id, nombre) };
  }

  // ── Alta y edición ──────────────────────────────────────────────────────

  async crear(
    tenantId: string,
    cicloId: string,
    quien: UsuarioActual,
    datos: {
      nombre: string;
      orden: number;
      inicia: string;
      termina: string;
      peso?: number;
    },
  ) {
    await this.exigirGestion(tenantId, quien);
    const ciclo = await this.exigirCiclo(tenantId, cicloId);

    const inicia = new Date(datos.inicia);
    const termina = new Date(datos.termina);
    if (termina.getTime() <= inicia.getTime()) {
      throw new BadRequestException('El periodo termina antes de empezar.');
    }

    const choqueNombre = await this.porNombre(tenantId, cicloId, datos.nombre);
    if (choqueNombre) {
      throw new ConflictException(
        `Ya existe el periodo «${datos.nombre}» en este ciclo. El nombre es la clave con la que se captura, así que no puede repetirse.`,
      );
    }
    const choqueOrden = await this.prisma.periodoEvaluacion.findFirst({
      where: { cicloId, orden: datos.orden },
    });
    if (choqueOrden) {
      throw new ConflictException(
        `El orden ${datos.orden} ya lo ocupa «${choqueOrden.nombre}».`,
      );
    }

    const creado = await this.prisma.periodoEvaluacion.create({
      data: {
        tenantId,
        cicloId,
        nombre: datos.nombre.trim(),
        orden: datos.orden,
        inicia,
        termina,
        peso: datos.peso ?? 0,
      },
    });

    return {
      periodo: this.aVista(creado),
      ciclo: { id: ciclo.id, nombre: ciclo.nombre },
      ...(await this.avisoPonderacion(tenantId, cicloId)),
    };
  }

  async actualizar(
    tenantId: string,
    periodoId: string,
    quien: UsuarioActual,
    datos: {
      nombre?: string;
      orden?: number;
      inicia?: string;
      termina?: string;
      peso?: number;
    },
  ) {
    await this.exigirGestion(tenantId, quien);
    const periodo = await this.exigirPeriodo(tenantId, periodoId);

    // Renombrar rompería el vínculo con `Calificacion.periodo`, que guarda la
    // cadena. Se permite solo mientras nadie haya capturado contra ella.
    if (datos.nombre && datos.nombre !== periodo.nombre) {
      const usos = await this.prisma.calificacion.count({
        where: { tenantId, periodo: periodo.nombre },
      });
      if (usos > 0) {
        throw new ConflictException(
          `No se puede renombrar «${periodo.nombre}»: hay ${usos} calificaciones capturadas con esa clave y se quedarían huérfanas.`,
        );
      }
      const choque = await this.porNombre(tenantId, periodo.cicloId, datos.nombre);
      if (choque) throw new ConflictException(`Ya existe «${datos.nombre}» en este ciclo.`);
    }

    if (datos.orden !== undefined && datos.orden !== periodo.orden) {
      const choque = await this.prisma.periodoEvaluacion.findFirst({
        where: { cicloId: periodo.cicloId, orden: datos.orden },
      });
      if (choque) throw new ConflictException(`El orden ${datos.orden} ya lo ocupa «${choque.nombre}».`);
    }

    const inicia = datos.inicia ? new Date(datos.inicia) : periodo.inicia;
    const termina = datos.termina ? new Date(datos.termina) : periodo.termina;
    if (termina.getTime() <= inicia.getTime()) {
      throw new BadRequestException('El periodo termina antes de empezar.');
    }

    const actualizado = await this.prisma.periodoEvaluacion.update({
      where: { id: periodoId },
      data: {
        ...(datos.nombre ? { nombre: datos.nombre.trim() } : {}),
        ...(datos.orden !== undefined ? { orden: datos.orden } : {}),
        inicia,
        termina,
        ...(datos.peso !== undefined ? { peso: datos.peso } : {}),
      },
    });

    return {
      periodo: this.aVista(actualizado),
      ...(await this.avisoPonderacion(tenantId, periodo.cicloId)),
    };
  }

  // ── Cierre y reapertura ─────────────────────────────────────────────────

  /**
   * Cerrar = dejar de aceptar calificaciones. No borra nada y no publica
   * boletas por su cuenta: son dos decisiones distintas.
   */
  async cerrar(tenantId: string, periodoId: string, quien: UsuarioActual, motivo?: string) {
    await this.exigirGestion(tenantId, quien);
    const periodo = await this.exigirPeriodo(tenantId, periodoId);
    if (periodo.cerradoEn) {
      throw new ConflictException(
        `«${periodo.nombre}» ya estaba cerrado desde ${periodo.cerradoEn.toISOString()}.`,
      );
    }
    const cerrado = await this.prisma.periodoEvaluacion.update({
      where: { id: periodoId },
      data: { cerradoEn: new Date() },
    });
    return {
      periodo: this.aVista(cerrado),
      cerradoPor: { id: quien.id, email: quien.email, rol: quien.rolReal ?? quien.rol },
      motivo: motivo ?? null,
    };
  }

  /**
   * Reabrir sí es delicado: vuelve a abrir la captura de un periodo cuyas
   * boletas puede que ya estén publicadas y vistas por las familias.
   *
   * Por eso: solo dirección/administración (un DOCENTE no se lo reabre solo),
   * y `motivo` es obligatorio. El rastro no lo escribe este método — lo
   * escribe `BitacoraInterceptor`, que ya guarda usuario, rol, IP, ruta,
   * cuerpo (con el motivo dentro) y resultado. Aquí solo se devuelve lo que
   * hay que poder leer después: qué periodo, cuántas boletas publicadas
   * quedaron de nuevo en riesgo de cambiar, y quién lo pidió.
   */
  async reabrir(tenantId: string, periodoId: string, quien: UsuarioActual, motivo: string) {
    if (!ROLES_REABRIR.has(quien.rol)) {
      throw new ForbiddenException(
        'Reabrir un periodo cerrado es decisión de dirección o administración.',
      );
    }
    await this.exigirPlantelEntero(tenantId, quien);
    const periodo = await this.exigirPeriodo(tenantId, periodoId);
    if (!periodo.cerradoEn) {
      throw new ConflictException(`«${periodo.nombre}» no está cerrado.`);
    }

    const boletasPublicadas = await this.prisma.boleta.count({
      where: { tenantId, periodoId, publicada: true },
    });

    const abierto = await this.prisma.periodoEvaluacion.update({
      where: { id: periodoId },
      data: { cerradoEn: null },
    });

    return {
      periodo: this.aVista(abierto),
      cerradoAntesEn: periodo.cerradoEn,
      reabiertoPor: { id: quien.id, email: quien.email, rol: quien.rol },
      motivo,
      boletasPublicadasAfectadas: boletasPublicadas,
      aviso:
        boletasPublicadas > 0
          ? `Hay ${boletasPublicadas} boletas ya publicadas de este periodo. Si se recapturan calificaciones habrá que volver a publicarlas.`
          : null,
    };
  }

  // ── Pesos ───────────────────────────────────────────────────────────────

  /**
   * Reparte el peso a partes iguales. Es una acción explícita, no algo que
   * pase solo: normalizar sin que nadie lo pida es cómo un promedio acaba
   * calculado sobre dos tercios del ciclo sin que se entere nadie.
   */
  async normalizarPesos(tenantId: string, cicloId: string, quien: UsuarioActual) {
    await this.exigirGestion(tenantId, quien);
    await this.exigirCiclo(tenantId, cicloId);
    const periodos = await this.prisma.periodoEvaluacion.findMany({
      where: { tenantId, cicloId },
      orderBy: { orden: 'asc' },
    });
    if (periodos.length === 0) {
      throw new BadRequestException('El ciclo no tiene periodos que ponderar.');
    }

    const antes = this.ponderacion(periodos.map((p) => this.aVista(p)));
    const nuevos = pesosEquitativos(periodos.length);
    await this.prisma.$transaction(
      periodos.map((p, i) =>
        this.prisma.periodoEvaluacion.update({
          where: { id: p.id },
          data: { peso: nuevos[i] as number },
        }),
      ),
    );

    const despues = await this.listar(tenantId, cicloId);
    return {
      cicloId,
      antes,
      periodos: despues.periodos,
      ponderacion: despues.ponderacion,
      normalizadoPor: { id: quien.id, email: quien.email, rol: quien.rol },
    };
  }

  // ── Migración de los datos que ya existen ───────────────────────────────

  /**
   * Qué pasaría si se migrara. Se puede pedir cuantas veces haga falta y no
   * escribe nada: es la mitad «comprobable» del encargo.
   */
  async vistaPreviaMigracion(tenantId: string, cicloId: string, quien?: UsuarioActual) {
    // Cuenta las boletas y calificaciones de TODO el plantel: es la vista previa de una escritura que una
    // dirección con nivel o carrera no hace, así que tampoco la ve.
    if (quien) await this.exigirPlantelEntero(tenantId, quien);
    const ciclo = await this.exigirCiclo(tenantId, cicloId);

    const [deBoletas, deCalificaciones, yaCreados] = await Promise.all([
      this.prisma.boleta.groupBy({ by: ['periodo'], where: { tenantId, cicloId }, _count: true }),
      this.prisma.calificacion.groupBy({ by: ['periodo'], where: { tenantId }, _count: true }),
      this.prisma.periodoEvaluacion.findMany({ where: { tenantId, cicloId } }),
    ]);

    const cadenas = this.ordenarClaves([
      ...new Set([...deBoletas.map((b) => b.periodo), ...deCalificaciones.map((c) => c.periodo)]),
    ]);
    const existentes = new Map(yaCreados.map((p) => [p.nombre, p]));
    const conteoBoletas = new Map(deBoletas.map((b) => [b.periodo, b._count]));
    const conteoCalifs = new Map(deCalificaciones.map((c) => [c.periodo, c._count]));

    const tramos = tramosDelCiclo(ciclo.inicia, ciclo.termina, cadenas.length);
    const sinEmparejar = await this.prisma.boleta.count({
      where: { tenantId, cicloId, periodoId: null, periodo: { notIn: cadenas } },
    });

    return {
      cicloId,
      ciclo: { nombre: ciclo.nombre, inicia: ciclo.inicia, termina: ciclo.termina },
      /**
       * Cómo se emparejan: la cadena que ya está en `Boleta.periodo` se vuelve
       * el `nombre` del periodo nuevo, tal cual. No hay heurística ni
       * adivinanza — y el emparejado es exacto por definición, porque la clave
       * es la propia cadena que el colegio ya usaba.
       */
      criterio:
        'PeriodoEvaluacion.nombre = la cadena exacta de Boleta.periodo. Emparejado exacto, sin heurística.',
      periodos: cadenas.map((nombre, i) => ({
        nombre,
        orden: i + 1,
        yaExiste: existentes.has(nombre),
        claveCanonica: esClavePeriodoCanonica(nombre),
        inicia: tramos[i]?.inicia ?? ciclo.inicia,
        termina: tramos[i]?.termina ?? ciclo.termina,
        boletasQueEmpareja: conteoBoletas.get(nombre) ?? 0,
        calificacionesQueCubre: conteoCalifs.get(nombre) ?? 0,
      })),
      boletasQueQuedaranSinPeriodo: sinEmparejar,
      /** Las fechas se parten en tramos iguales del ciclo: es una suposición. */
      supuestos: [
        'inicia/termina se derivan partiendo el ciclo en tramos iguales; el colegio debería corregirlas.',
        'El peso queda en 0 salvo que se pida pesoEquitativo: nadie ha dicho todavía cuánto vale cada periodo.',
      ],
    };
  }

  /**
   * Da de alta los periodos que ya viven en las cadenas y enlaza las boletas.
   *
   * Es reversible por construcción: **solo escribe `Boleta.periodoId`, nunca
   * toca `Boleta.periodo`**. La cadena original sigue ahí como testigo, así
   * que deshacer es poner el `periodoId` en null y las 404 boletas quedan
   * exactamente como estaban.
   */
  async migrar(
    tenantId: string,
    cicloId: string,
    quien: UsuarioActual,
    opciones: { pesoEquitativo?: boolean } = {},
  ) {
    await this.exigirGestion(tenantId, quien);
    const previa = await this.vistaPreviaMigracion(tenantId, cicloId);

    const pesos = opciones.pesoEquitativo
      ? pesosEquitativos(previa.periodos.length)
      : previa.periodos.map(() => 0);

    let creados = 0;
    const idsPorNombre = new Map<string, string>();
    for (const [i, p] of previa.periodos.entries()) {
      const existente = await this.porNombre(tenantId, cicloId, p.nombre);
      if (existente) {
        idsPorNombre.set(p.nombre, existente.id);
        continue;
      }
      const nuevo = await this.prisma.periodoEvaluacion.create({
        data: {
          tenantId,
          cicloId,
          nombre: p.nombre,
          orden: p.orden,
          inicia: p.inicia,
          termina: p.termina,
          peso: pesos[i] ?? 0,
        },
      });
      idsPorNombre.set(p.nombre, nuevo.id);
      creados += 1;
    }

    let boletasEnlazadas = 0;
    for (const [nombre, periodoId] of idsPorNombre) {
      const { count } = await this.prisma.boleta.updateMany({
        where: { tenantId, cicloId, periodo: nombre },
        data: { periodoId },
      });
      boletasEnlazadas += count;
    }

    const totalBoletas = await this.prisma.boleta.count({ where: { tenantId, cicloId } });
    const huerfanas = await this.prisma.boleta.count({
      where: { tenantId, cicloId, periodoId: null },
    });
    const despues = await this.listar(tenantId, cicloId);

    return {
      cicloId,
      criterio: previa.criterio,
      periodosCreados: creados,
      periodosTotales: despues.periodos.length,
      boletasEnlazadas,
      boletasTotales: totalBoletas,
      boletasSinPeriodo: huerfanas,
      ponderacion: despues.ponderacion,
      periodos: despues.periodos,
      reversible:
        'Boleta.periodo (la cadena original) no se tocó. POST .../periodos/migrar/deshacer devuelve todo al estado anterior.',
    };
  }

  /** Desenlaza y borra los periodos que la migración dejó vacíos de contenido. */
  async deshacerMigracion(tenantId: string, cicloId: string, quien: UsuarioActual) {
    await this.exigirGestion(tenantId, quien);
    await this.exigirCiclo(tenantId, cicloId);

    const { count: desenlazadas } = await this.prisma.boleta.updateMany({
      where: { tenantId, cicloId, periodoId: { not: null } },
      data: { periodoId: null },
    });

    // Solo se borran los que quedaron sin boletas y sin cerrar: un periodo que
    // alguien cerró a mano es trabajo humano, no residuo de la migración.
    const candidatos = await this.prisma.periodoEvaluacion.findMany({
      where: { tenantId, cicloId, cerradoEn: null },
      include: { _count: { select: { boletas: true } } },
    });
    const aBorrar = candidatos.filter((p) => p._count.boletas === 0).map((p) => p.id);
    const { count: borrados } = await this.prisma.periodoEvaluacion.deleteMany({
      where: { id: { in: aBorrar } },
    });

    return {
      cicloId,
      boletasDesenlazadas: desenlazadas,
      periodosBorrados: borrados,
      periodosConservados: candidatos.length - borrados,
      deshechoPor: { id: quien.id, email: quien.email, rol: quien.rol },
    };
  }

  // ── Promedios derivados ─────────────────────────────────────────────────

  /**
   * El promedio del alumno por periodo y la calificación final del ciclo,
   * derivados de lo capturado. Nadie teclea el promedio.
   */
  async promediosDeAlumno(tenantId: string, cicloId: string, alumnoId: string) {
    await this.exigirCiclo(tenantId, cicloId);
    const periodos = await this.prisma.periodoEvaluacion.findMany({
      where: { tenantId, cicloId },
      orderBy: { orden: 'asc' },
    });

    const tramos: TramoDelCiclo[] = [];
    const detalle = [];
    for (const p of periodos) {
      const califs = await this.prisma.calificacion.findMany({
        where: { tenantId, alumnoId, periodo: p.nombre },
        select: { valor: true, cursoId: true },
      });
      const promedio = promedioDePeriodo(califs);
      tramos.push({
        periodoId: p.id,
        nombre: p.nombre,
        peso: Number(p.peso),
        promedio,
      });
      detalle.push({
        periodoId: p.id,
        nombre: p.nombre,
        orden: p.orden,
        peso: Number(p.peso),
        cerrado: p.cerradoEn !== null,
        materias: califs.length,
        promedio,
      });
    }

    const final: PromedioFinal = promedioFinalPonderado(tramos);
    return {
      alumnoId,
      cicloId,
      periodos: detalle,
      ponderacion: this.ponderacion(periodos.map((p) => this.aVista(p))),
      final,
      parcial: promedioParcialPonderado(tramos),
    };
  }

  // ── Utilidades compartidas ──────────────────────────────────────────────

  /** Veredicto de captura para la cadena que llega en un upsert. */
  async veredictoDeCaptura(tenantId: string, cicloId: string, nombrePeriodo: string) {
    const periodo = await this.porNombre(tenantId, cicloId, nombrePeriodo);
    return { periodo, veredicto: puedeCapturarseEn(periodo) };
  }

  ponderacion(periodos: readonly { id: string; nombre: string; peso: number }[]): VeredictoPesos {
    return veredictoPesos(periodos.map((p) => ({ id: p.id, nombre: p.nombre, peso: p.peso })));
  }

  private async avisoPonderacion(tenantId: string, cicloId: string) {
    const { ponderacion } = await this.listar(tenantId, cicloId);
    return {
      ponderacion,
      aviso: ponderacion.cuadra
        ? null
        : `Los pesos del ciclo suman ${ponderacion.suma}. Mientras no sumen 1 la calificación final del ciclo no se calcula.`,
    };
  }

  private aVista(p: {
    id: string;
    nombre: string;
    orden: number;
    inicia: Date;
    termina: Date;
    peso: unknown;
    cerradoEn: Date | null;
    _count?: { boletas: number };
  }): PeriodoDeLista {
    return {
      id: p.id,
      nombre: p.nombre,
      orden: p.orden,
      inicia: p.inicia,
      termina: p.termina,
      // Prisma devuelve Decimal, que serializado a JSON es un objeto raro.
      peso: Number(p.peso),
      cerradoEn: p.cerradoEn,
      claveCanonica: esClavePeriodoCanonica(p.nombre),
      boletas: p._count?.boletas ?? 0,
    };
  }

  /** `2026-T10` va después de `2026-T2`, no antes. */
  private ordenarClaves(cadenas: string[]): string[] {
    const partes = (s: string) => {
      const m = /^(\d{4})-([A-Za-z])(\d{1,2})$/.exec(s.trim());
      return m ? { anio: Number(m[1]), tipo: m[2] as string, num: Number(m[3]) } : null;
    };
    return [...cadenas].sort((a, b) => {
      const pa = partes(a);
      const pb = partes(b);
      if (pa && pb) {
        return pa.anio - pb.anio || pa.tipo.localeCompare(pb.tipo) || pa.num - pb.num;
      }
      if (pa) return -1;
      if (pb) return 1;
      return a.localeCompare(b, 'es');
    });
  }

  private async exigirGestion(tenantId: string, quien: UsuarioActual) {
    if (!ROLES_GESTION.has(quien.rol)) {
      throw new ForbiddenException(
        'Los periodos del ciclo los administra dirección o administración.',
      );
    }
    await this.exigirPlantelEntero(tenantId, quien);
  }

  /**
   * Un periodo no tiene nivel: es uno para todo el ciclo y cerrarlo, reabrirlo, pesarlo o migrarlo mueve las
   * boletas de todos los niveles. Una dirección con nivel o carrera no puede recortar una escritura así, así que
   * la consulta pero no la cambia (decisión a, 05-12-2026); sin nivel ni carrera asignados, el 403 dice a quién
   * pedirlos. Administración, rectoría y los papeles «como» dirección pasan sin tocar la base.
   */
  private async exigirPlantelEntero(tenantId: string, quien: UsuarioActual) {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'TODO') return;
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    throw new ForbiddenException(MENSAJE_PERIODOS_SON_DE_TODO_EL_PLANTEL);
  }

  private async exigirCiclo(tenantId: string, cicloId: string) {
    const ciclo = await this.prisma.cicloEscolar.findFirst({ where: { id: cicloId, tenantId } });
    if (!ciclo) throw new NotFoundException('Ciclo escolar no encontrado');
    return ciclo;
  }

  private async exigirPeriodo(tenantId: string, periodoId: string) {
    const periodo = await this.prisma.periodoEvaluacion.findFirst({
      where: { id: periodoId, tenantId },
    });
    if (!periodo) throw new NotFoundException('Periodo de evaluación no encontrado');
    return periodo;
  }
}
