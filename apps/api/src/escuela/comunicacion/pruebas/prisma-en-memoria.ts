/**
 * Una base de datos en memoria con la forma de `PrismaService` que usan los servicios de comunicados y mensajes.
 *
 * Existe para poder probar el **aislamiento por colegio y por persona** de verdad: con datos de dos colegios, dos
 * maestras y varias familias, y no con respuestas enlatadas que pasan aunque a la consulta le falte el `tenantId`.
 * Evalúa los `where` que usan estos servicios (igualdad, `in`, `not`, `gt/gte/lt/lte`, `AND/OR/NOT`, relaciones
 * `is`, y a muchos con `some`/`none`/`every`) y simula los únicos de la base (`P2002`). Cada llamada queda en `llamadas`, para comprobar que NINGUNA
 * consulta sale sin `tenantId`.
 *
 * No es parte de la aplicación: `tsconfig.build.json` excluye esta carpeta.
 */

export type Fila = Record<string, unknown> & { id?: string };
export type Tablas = Record<string, Fila[]>;

interface Relacion {
  /** Modelo al que apunta. */
  a: string;
  /** Campo de ESTA fila que guarda el id del otro (relación a uno). */
  fk?: string;
}

/** Solo las relaciones que los servicios consultan. */
const RELACIONES: Record<string, Record<string, Relacion>> = {
  alumno: { persona: { a: 'persona', fk: 'personaId' }, grupo: { a: 'grupoEscolar', fk: 'grupoId' } },
  grupoEscolar: { ciclo: { a: 'cicloEscolar', fk: 'cicloId' } },
  destinatarioComunicado: { comunicado: { a: 'comunicado', fk: 'comunicadoId' } },
  inscripcionSeccion: { alumno: { a: 'alumno', fk: 'alumnoId' }, curso: { a: 'curso', fk: 'cursoId' } },
};

/** Relaciones a muchos que los servicios filtran con `some`/`none`/`every`: campo → modelo hijo y su llave. */
const MUCHOS: Record<string, Record<string, { a: string; fk: string }>> = {
  alumno: { inscripcionesSeccion: { a: 'inscripcionSeccion', fk: 'alumnoId' } },
  curso: { inscripciones: { a: 'inscripcionSeccion', fk: 'cursoId' } },
};

/** Hijos que se crean anidados (`create: { destinos: { create: [...] } }`): campo → modelo hijo y su llave. */
const ANIDADOS: Record<string, Record<string, { modelo: string; fk: string }>> = {
  comunicado: {
    destinos: { modelo: 'destinoComunicado', fk: 'comunicadoId' },
    adjuntos: { modelo: 'adjuntoComunicado', fk: 'comunicadoId' },
  },
};

/** Los índices únicos de la base que los servicios usan para ser idempotentes. Una parte nula no choca. */
const UNICOS: Record<string, string[][]> = {
  conversacion: [['tenantId', 'docenteId', 'tutorId']],
  mensaje: [['conversacionId', 'clienteId']],
  inscripcionSeccion: [['alumnoId', 'cursoId']],
  notificacion: [['tenantId', 'claveUnica']],
  destinatarioComunicado: [
    ['comunicadoId', 'tutorId'],
    ['comunicadoId', 'alumnoId'],
  ],
};

/** Los valores por omisión de la base que los servicios no escriben. */
const DEFECTOS: Record<string, Fila> = {
  comunicado: { pideConfirmacion: false },
  reporteConversacion: { estado: 'ABIERTO', origen: 'REPORTE' },
  notificacion: { estado: 'PENDIENTE', canal: 'INAPP', intentos: 0 },
};

/** Modelos que, por diseño, no tienen `tenantId` (se leen por un id que ya salió de un modelo con él). */
export const SIN_TENANT = new Set(['relacionTutorAlumno']);

export interface Llamada {
  modelo: string;
  metodo: string;
  args: Record<string, unknown> | undefined;
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !(v instanceof Date) && !Array.isArray(v);

const valor = (v: unknown) => (v instanceof Date ? v.getTime() : v);

function comparar(a: unknown, b: unknown): number {
  const x = valor(a);
  const y = valor(b);
  if (x === y) return 0;
  if (x === null || x === undefined) return -1;
  if (y === null || y === undefined) return 1;
  return (x as number | string) < (y as number | string) ? -1 : 1;
}

let contador = 0;

export class PrismaEnMemoria {
  // Cada modelo de Prisma (`prisma.comunicado`, `prisma.mensaje`…) lo atiende el Proxy del constructor; los
  // servicios lo reciben como `PrismaService` (`prisma as never`), así que no hace falta tiparlos aquí.
  readonly llamadas: Llamada[] = [];
  /** `'modelo.metodo'` (o `'$transaction'`) → el error que esa llamada debe lanzar: para probar qué pasa cuando la base falla. */
  readonly fallos = new Map<string, Error>();

  constructor(public tablas: Tablas = {}) {
    for (const nombre of [
      'comunicado',
      'destinoComunicado',
      'destinatarioComunicado',
      'adjuntoComunicado',
      'conversacion',
      'mensaje',
      'reporteConversacion',
      'revisionConversacion',
      'notificacion',
      'bitacora',
    ]) {
      this.tablas[nombre] ??= [];
    }
    return new Proxy(this, {
      get: (objetivo, prop: string) => {
        if (prop in objetivo || typeof prop === 'symbol') return (objetivo as never)[prop];
        return objetivo.modelo(prop);
      },
    });
  }

  /** Para sembrar o leer lo que quedó escrito. */
  fila(modelo: string): Fila[] {
    return (this.tablas[modelo] ??= []);
  }

  async $transaction<T>(f: (tx: PrismaEnMemoria) => Promise<T>): Promise<T> {
    const fallo = this.fallos.get('$transaction');
    if (fallo) throw fallo;
    return f(this);
  }

  /* ───────────────────────────── evaluación de `where` ───────────────────────────── */

  private coincideCampo(fila: Fila, campo: string, cond: unknown): boolean {
    const v = fila[campo];
    if (cond instanceof Date || !esObjeto(cond)) {
      if (cond === null) return v === null || v === undefined;
      return valor(v) === valor(cond);
    }
    for (const [op, esperado] of Object.entries(cond)) {
      switch (op) {
        case 'equals':
          if (valor(v) !== valor(esperado)) return false;
          break;
        case 'in':
          if (!(esperado as unknown[]).map(valor).includes(valor(v))) return false;
          break;
        case 'notIn':
          if ((esperado as unknown[]).map(valor).includes(valor(v))) return false;
          break;
        case 'not':
          if (esperado === null) {
            if (v === null || v === undefined) return false;
          } else if (valor(v) === valor(esperado)) return false;
          break;
        case 'gt':
          if (v === null || v === undefined || comparar(v, esperado) <= 0) return false;
          break;
        case 'gte':
          if (v === null || v === undefined || comparar(v, esperado) < 0) return false;
          break;
        case 'lt':
          if (v === null || v === undefined || comparar(v, esperado) >= 0) return false;
          break;
        case 'lte':
          if (v === null || v === undefined || comparar(v, esperado) > 0) return false;
          break;
        default:
          throw new Error(`PrismaEnMemoria: operador no soportado «${op}» en ${campo}`);
      }
    }
    return true;
  }

  private coincide(modelo: string, fila: Fila, donde: unknown): boolean {
    if (!esObjeto(donde)) return true;
    for (const [clave, cond] of Object.entries(donde)) {
      if (cond === undefined) continue;
      if (clave === 'AND') {
        const lista = Array.isArray(cond) ? cond : [cond];
        if (!lista.every((c) => this.coincide(modelo, fila, c))) return false;
      } else if (clave === 'OR') {
        if (!(cond as unknown[]).some((c) => this.coincide(modelo, fila, c))) return false;
      } else if (clave === 'NOT') {
        const lista = Array.isArray(cond) ? cond : [cond];
        if (lista.some((c) => this.coincide(modelo, fila, c))) return false;
      } else if (MUCHOS[modelo]?.[clave]) {
        const rel = MUCHOS[modelo]![clave]!;
        const hijos = this.fila(rel.a).filter((h) => h[rel.fk] === fila.id);
        for (const [op, sub] of Object.entries(cond as Record<string, unknown>)) {
          const ok = hijos.filter((h) => this.coincide(rel.a, h, sub));
          if (op === 'some' && ok.length === 0) return false;
          if (op === 'none' && ok.length > 0) return false;
          if (op === 'every' && ok.length !== hijos.length) return false;
          if (!['some', 'none', 'every'].includes(op)) {
            throw new Error(`PrismaEnMemoria: operador no soportado «${op}» en ${clave}`);
          }
        }
      } else if (RELACIONES[modelo]?.[clave]) {
        const rel = RELACIONES[modelo]![clave]!;
        const otro = this.fila(rel.a).find((f) => f.id === fila[rel.fk!]);
        const sub = esObjeto(cond) && 'is' in cond ? cond.is : cond;
        if (!otro || !this.coincide(rel.a, otro, sub)) return false;
      } else if (!this.coincideCampo(fila, clave, cond)) {
        return false;
      }
    }
    return true;
  }

  /* ───────────────────────────── proyección, orden y paginación ───────────────────────────── */

  private proyectar(modelo: string, fila: Fila, select: unknown): Fila {
    if (!esObjeto(select)) return { ...fila };
    const salida: Fila = {};
    for (const [campo, pedido] of Object.entries(select)) {
      if (!pedido) continue;
      const rel = RELACIONES[modelo]?.[campo];
      if (rel) {
        const otro = this.fila(rel.a).find((f) => f.id === fila[rel.fk!]);
        salida[campo] = otro ? this.proyectar(rel.a, otro, esObjeto(pedido) ? pedido.select : undefined) : null;
      } else {
        salida[campo] = fila[campo] ?? null;
      }
    }
    return salida;
  }

  private ordenar(filas: Fila[], orderBy: unknown): Fila[] {
    const criterios = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).flatMap((o) =>
      Object.entries(o as Record<string, 'asc' | 'desc'>),
    );
    if (criterios.length === 0) return [...filas];
    return [...filas].sort((a, b) => {
      for (const [campo, sentido] of criterios) {
        const c = comparar(a[campo], b[campo]);
        if (c !== 0) return sentido === 'desc' ? -c : c;
      }
      return 0;
    });
  }

  private leer(modelo: string, args: Record<string, unknown> = {}): Fila[] {
    let filas = this.fila(modelo).filter((f) => this.coincide(modelo, f, args.where));
    filas = this.ordenar(filas, args.orderBy);
    if (Array.isArray(args.distinct) && args.distinct.length) {
      const vistos = new Set<string>();
      filas = filas.filter((f) => {
        const k = (args.distinct as string[]).map((c) => String(valor(f[c]))).join('|');
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      });
    }
    if (esObjeto(args.cursor)) {
      const i = filas.findIndex((f) => f.id === (args.cursor as { id: string }).id);
      filas = i < 0 ? [] : filas.slice(i);
    }
    if (typeof args.skip === 'number') filas = filas.slice(args.skip);
    if (typeof args.take === 'number') filas = filas.slice(0, args.take);
    return filas;
  }

  /* ───────────────────────────── escritura ───────────────────────────── */

  private choca(modelo: string, nueva: Fila): boolean {
    return (UNICOS[modelo] ?? []).some((cols) => {
      if (cols.some((c) => nueva[c] === null || nueva[c] === undefined)) return false;
      return this.fila(modelo).some((f) => cols.every((c) => valor(f[c]) === valor(nueva[c])));
    });
  }

  private insertar(modelo: string, datos: Record<string, unknown>): Fila {
    const nueva: Fila = { ...(DEFECTOS[modelo] ?? {}) };
    const anidados = ANIDADOS[modelo] ?? {};
    for (const [k, v] of Object.entries(datos)) if (!anidados[k]) nueva[k] = v;
    nueva.id ??= `${modelo}-${++contador}`;
    nueva.creadoEn ??= new Date();
    if (this.choca(modelo, nueva)) {
      const e = new Error(`Unique constraint failed on ${modelo}`) as Error & { code: string };
      e.code = 'P2002';
      throw e;
    }
    this.fila(modelo).push(nueva);
    for (const [campo, def] of Object.entries(anidados)) {
      const hijos = (datos[campo] as { create?: Array<Record<string, unknown>> } | undefined)?.create ?? [];
      for (const h of hijos) this.insertar(def.modelo, { ...h, [def.fk]: nueva.id });
    }
    return nueva;
  }

  /* ───────────────────────────── la interfaz de cada modelo ───────────────────────────── */

  private modelo(nombre: string) {
    const registrar = (metodo: string, args: unknown) => {
      this.llamadas.push({ modelo: nombre, metodo, args: args as Record<string, unknown> | undefined });
      const fallo = this.fallos.get(`${nombre}.${metodo}`);
      if (fallo) throw fallo;
    };
    return {
      findMany: async (args?: Record<string, unknown>) => {
        registrar('findMany', args);
        return this.leer(nombre, args).map((f) => this.proyectar(nombre, f, args?.select));
      },
      findFirst: async (args?: Record<string, unknown>) => {
        registrar('findFirst', args);
        const f = this.leer(nombre, { ...args, take: 1 })[0];
        return f ? this.proyectar(nombre, f, args?.select) : null;
      },
      count: async (args?: Record<string, unknown>) => {
        registrar('count', args);
        return this.leer(nombre, { where: args?.where }).length;
      },
      groupBy: async (args: Record<string, unknown>) => {
        registrar('groupBy', args);
        const por = args.by as string[];
        const grupos = new Map<string, { clave: Fila; n: number }>();
        for (const f of this.leer(nombre, { where: args.where })) {
          const k = por.map((c) => String(valor(f[c]))).join('|');
          const g = grupos.get(k) ?? { clave: Object.fromEntries(por.map((c) => [c, f[c]])), n: 0 };
          g.n += 1;
          grupos.set(k, g);
        }
        return [...grupos.values()].map((g) => ({ ...g.clave, _count: { _all: g.n } }));
      },
      create: async (args: { data: Record<string, unknown>; select?: unknown }) => {
        registrar('create', args);
        return this.proyectar(nombre, this.insertar(nombre, args.data), args.select);
      },
      createMany: async (args: { data: Array<Record<string, unknown>>; skipDuplicates?: boolean }) => {
        registrar('createMany', args);
        let count = 0;
        for (const d of args.data) {
          try {
            this.insertar(nombre, d);
            count += 1;
          } catch (e) {
            if (!(args.skipDuplicates && (e as { code?: string }).code === 'P2002')) throw e;
          }
        }
        return { count };
      },
      updateMany: async (args: { where?: unknown; data: Record<string, unknown> }) => {
        registrar('updateMany', args);
        const filas = this.leer(nombre, { where: args.where });
        for (const f of filas) Object.assign(f, args.data);
        return { count: filas.length };
      },
    };
  }
}

/** ¿Hay alguna consulta o escritura que salió sin `tenantId`? Devuelve las que faltan. */
export function llamadasSinTenant(prisma: PrismaEnMemoria): string[] {
  const malas: string[] = [];
  for (const l of prisma.llamadas) {
    if (SIN_TENANT.has(l.modelo)) continue;
    const args = l.args ?? {};
    const donde = (args.where ?? {}) as Record<string, unknown>;
    const datos = args.data;
    const tiene = (o: unknown) => esObjeto(o) && typeof o.tenantId === 'string' && o.tenantId.length > 0;
    let bien: boolean;
    if (l.metodo === 'create') bien = tiene(datos);
    else if (l.metodo === 'createMany') bien = (datos as unknown[]).every(tiene);
    else bien = tiene(donde);
    if (!bien) malas.push(`${l.modelo}.${l.metodo} ${JSON.stringify(args).slice(0, 160)}`);
  }
  return malas;
}
