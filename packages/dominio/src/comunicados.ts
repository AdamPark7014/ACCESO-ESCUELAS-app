/**
 * Comunicados, mensajes directos y «Enterado»: las reglas, sin base de datos.
 *
 * Decisión de Adam por tarjeta, 05-12-2026 19:59 UTC («Sí, aplica las 3»):
 *
 * 1. **Comunicados.** Administración y rectoría mandan a todo el plantel. Cada dirección manda solo a su nivel
 *    o carrera (el mismo recorte, y la misma falla cerrada, que `alcance-direccion.ts`). El maestro manda solo a
 *    los grupos o cursos que atiende. Caja, prefectura y recepción no mandan; los demás roles tampoco, salvo que
 *    su capacidad ya lo implique, y ante la duda, no. Llega a los tutores de los alumnos del destino y, si
 *    tienen cuenta, a los alumnos.
 * 2. **Mensajes directos.** Uno a uno, solo entre un maestro y las familias de sus alumnos; puede iniciar
 *    cualquiera de los dos. No se borran: se ocultan para quien los ve. La dirección abre una conversación solo
 *    ante un reporte (o una alerta) y cada apertura queda en la bitácora. Nadie más lee mensajes ajenos.
 * 3. **«Enterado».** Quien manda marca si el comunicado pide confirmación y ve, por destinatario, quién lo leyó,
 *    quién confirmó y quién no.
 *
 * Aquí vive solo la parte pura. La API resuelve ids y alcance contra la base y le pregunta a estas funciones; la
 * web y las apps usan las mismas constantes y las mismas etiquetas.
 */

import {
  direccionConAlcance,
  grupoEnAlcance,
  MENSAJE_DIRECCION_SIN_ALCANCE,
  MENSAJE_FUERA_DE_ALCANCE,
  type AlcanceDireccion,
} from './alcance-direccion';
import {
  TIPOS_DESTINO_COMUNICADO,
  type LadoConversacion,
  type NivelEscolar,
  type RolUsuario,
  type TipoDestinoComunicado,
} from './enums';

/* ══════════════════════════════════════════════════════════════════════════
   LÍMITES Y TEXTOS
   ══════════════════════════════════════════════════════════════════════════ */

export const LIMITES_COMUNICADO = Object.freeze({
  titulo: 160,
  cuerpo: 5000,
  /** PDF o imagen, con el mismo filtro de tipo real, tamaño (25 MB) y antivirus que las entregas. */
  adjuntos: 5,
  /** Cuántos destinos distintos admite un comunicado (un plantel entero es uno solo). */
  destinos: 20,
});

export const LIMITES_REPORTE = Object.freeze({
  /** Lo que escribe quien reporta (o la dirección al cerrar). */
  descripcion: 1000,
});

export const LIMITES_MENSAJE = Object.freeze({
  cuerpo: 2000,
  /** Cuántos mensajes trae una página de la conversación. */
  pagina: 50,
});

/** Lo que ven los dos lados de una conversación, siempre, bajo el título. */
export const AVISO_ESCUELA_CONSERVA_LA_CONVERSACION =
  'La escuela conserva esta conversación. Si algo no se siente bien, usa «Reportar»: solo entonces la dirección puede revisarla.';

/** El texto que acompaña al aviso de un mensaje: nunca lleva el contenido. */
export const TITULO_AVISO_MENSAJE = 'Tienes un mensaje nuevo';
export const CUERPO_AVISO_MENSAJE = 'Ábrelo en tu portal para leerlo.';

/** El 403 de quien no manda comunicados. */
export const MENSAJE_NO_MANDA_COMUNICADOS =
  'Tu cargo no manda comunicados. Los mandan administración, rectoría, cada dirección a su nivel o carrera y cada maestro a sus grupos.';

export const MENSAJE_DESTINO_FUERA_DE_TU_ALCANCE =
  'Ese destino no es de los que tu cargo puede alcanzar. Elige uno de la lista que se te ofrece.';

export const MENSAJE_FAMILIA_NO_ES_DE_TUS_ALUMNOS =
  'Solo puedes escribir a las familias de los alumnos de los grupos que atiendes.';

/* ══════════════════════════════════════════════════════════════════════════
   DESTINOS DE UN COMUNICADO
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * A dónde va un comunicado, ya resuelto contra la base: el tipo y lo que hace falta para decidir si cae en el
 * recorte de quien lo manda (el nivel y la carrera del grupo, aunque el destino sea un grupo o un curso).
 */
export interface DestinoDeComunicado {
  tipo: TipoDestinoComunicado;
  nivel?: NivelEscolar | string | null;
  programaId?: string | null;
  grupoId?: string | null;
  cursoId?: string | null;
}

export interface QuienMandaComunicados {
  /** El rol con el que pasó `RolesGuard` (DIRECTOR si entró rectoría «como» dirección). */
  rol: RolUsuario;
  /** El rol real cuando entró «como» otro (RECTOR). */
  rolReal?: RolUsuario | null;
}

/** Lo que el servidor sabe de quien manda, además de su rol. */
export interface PermisosDeEnvio {
  /** Solo cuenta para una dirección de verdad; el resto recibe `TODO` (ver `alcanceDeDireccion`). */
  alcance: AlcanceDireccion;
  /** Grupos que atiende un maestro: los que da más aquellos de los que es titular. */
  grupoIdsQueAtiende: readonly string[];
  /** Cursos que da un maestro (con su vigencia ya filtrada). */
  cursoIdsQueAtiende: readonly string[];
}

export type VeredictoDeEnvio = { permitido: true } | { permitido: false; motivo: string };

/** El cargo con el que se manda, sin el disfraz de la equivalencia. */
export function rolDeQuienManda(quien: QuienMandaComunicados): RolUsuario {
  return quien.rolReal ?? quien.rol;
}

/**
 * ¿Este cargo manda comunicados? Es el espejo de `puedeEnviarComunicados`: administración, dirección (con su
 * recorte), rectoría y docente. Se escribe aparte para que la API lo pueda negar aunque `RolesGuard` haya dejado
 * pasar, y para que una prueba tabla lo cuente por los 14 roles.
 */
export function mandaComunicados(quien: QuienMandaComunicados): boolean {
  const real = rolDeQuienManda(quien);
  return real === 'ADMIN' || real === 'RECTOR' || real === 'DIRECTOR' || real === 'DOCENTE';
}

/**
 * Los tipos de destino que se le ofrecen a este cargo. La lista concreta (qué niveles, qué grupos) la arma la
 * API con la base; esto dice cuáles categorías aparecen en el selector.
 */
export function tiposDeDestinoQuePuede(
  quien: QuienMandaComunicados,
  permisos: Pick<PermisosDeEnvio, 'alcance'>,
): TipoDestinoComunicado[] {
  const real = rolDeQuienManda(quien);
  if (real === 'ADMIN' || real === 'RECTOR') return [...TIPOS_DESTINO_COMUNICADO];
  if (real === 'DOCENTE') return ['GRUPO', 'CURSO'];
  if (real === 'DIRECTOR') {
    const a = permisos.alcance;
    if (a.tipo === 'TODO') return [...TIPOS_DESTINO_COMUNICADO];
    if (a.tipo === 'SIN_ASIGNAR') return [];
    // El plantel entero también (decisión de Adam, 06-12-2026: «la dirección puede mandar a todo el plantel»). Un
    // aviso general —suspensión de clases, un simulacro— es de la escuela; el recorte sigue mandando en lo que la
    // dirección LEE (alumnos, cobranza, conversaciones), no en a quién avisa.
    const tipos: TipoDestinoComunicado[] = ['PLANTEL'];
    if (a.niveles.length > 0) tipos.push('NIVEL');
    if (a.programaIds.length > 0) tipos.push('PROGRAMA');
    tipos.push('GRUPO', 'CURSO');
    return tipos;
  }
  return [];
}

/**
 * ¿Puede este cargo mandar un comunicado a este destino?
 *
 * Falla cerrado: sin cargo que mande, sin alcance asignado, sin el grupo en la lista del maestro o con un tipo
 * de destino que no se reconoce, la respuesta es no (y la razón, en palabras de quien la lee).
 */
export function puedeMandarComunicadoA(
  quien: QuienMandaComunicados,
  permisos: PermisosDeEnvio,
  destino: DestinoDeComunicado,
): VeredictoDeEnvio {
  if (!mandaComunicados(quien)) return { permitido: false, motivo: MENSAJE_NO_MANDA_COMUNICADOS };
  if (!TIPOS_DESTINO_COMUNICADO.includes(destino.tipo)) {
    return { permitido: false, motivo: MENSAJE_DESTINO_FUERA_DE_TU_ALCANCE };
  }
  const real = rolDeQuienManda(quien);
  if (real === 'ADMIN' || real === 'RECTOR') return { permitido: true };

  if (real === 'DOCENTE') {
    if (destino.tipo === 'GRUPO' && destino.grupoId && permisos.grupoIdsQueAtiende.includes(destino.grupoId)) {
      return { permitido: true };
    }
    if (destino.tipo === 'CURSO' && destino.cursoId && permisos.cursoIdsQueAtiende.includes(destino.cursoId)) {
      return { permitido: true };
    }
    return { permitido: false, motivo: MENSAJE_DESTINO_FUERA_DE_TU_ALCANCE };
  }

  // DIRECTOR de verdad: el plantel entero (decisión de Adam, 06-12-2026) y, de lo demás, su nivel o su carrera.
  // Sin asignación no manda a nadie: no se sabe de qué dirección es.
  const alcance = permisos.alcance;
  if (alcance.tipo === 'SIN_ASIGNAR') return { permitido: false, motivo: MENSAJE_DIRECCION_SIN_ALCANCE };
  if (alcance.tipo === 'TODO') return { permitido: true };
  switch (destino.tipo) {
    case 'PLANTEL':
      return { permitido: true };
    case 'NIVEL':
      return destino.nivel && alcance.niveles.includes(destino.nivel as NivelEscolar)
        ? { permitido: true }
        : { permitido: false, motivo: MENSAJE_FUERA_DE_ALCANCE };
    case 'PROGRAMA':
      return destino.programaId && alcance.programaIds.includes(destino.programaId)
        ? { permitido: true }
        : { permitido: false, motivo: MENSAJE_FUERA_DE_ALCANCE };
    case 'GRUPO':
    case 'CURSO':
      return destino.nivel && grupoEnAlcance(alcance, { nivel: destino.nivel, programaId: destino.programaId })
        ? { permitido: true }
        : { permitido: false, motivo: MENSAJE_FUERA_DE_ALCANCE };
    default:
      return { permitido: false, motivo: MENSAJE_DESTINO_FUERA_DE_TU_ALCANCE };
  }
}

/** Cómo se llama cada nivel en un selector de destinos. */
export const ETIQUETA_NIVEL: Readonly<Record<NivelEscolar, string>> = Object.freeze({
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
});

/**
 * Cómo se lee un destino en la lista de enviados («Todo el plantel», «Primaria», «Grupo 3.º A», «Matemáticas ·
 * 3.º A»). La API la guarda al mandar, para que un grupo renombrado o borrado después no cambie lo que se mandó.
 */
export function etiquetaDeDestino(d: {
  tipo: TipoDestinoComunicado;
  nivel?: NivelEscolar | string | null;
  programaNombre?: string | null;
  grupoNombre?: string | null;
  cursoNombre?: string | null;
}): string {
  switch (d.tipo) {
    case 'PLANTEL':
      return 'Todo el plantel';
    case 'NIVEL':
      return ETIQUETA_NIVEL[d.nivel as NivelEscolar] ?? 'Un nivel';
    case 'PROGRAMA':
      return d.programaNombre ? `Carrera ${d.programaNombre}` : 'Una carrera';
    case 'GRUPO':
      return d.grupoNombre ? `Grupo ${d.grupoNombre}` : 'Un grupo';
    case 'CURSO':
      return d.cursoNombre
        ? d.grupoNombre
          ? `${d.cursoNombre} · ${d.grupoNombre}`
          : d.cursoNombre
        : 'Un curso';
    default:
      return 'Un destino';
  }
}

/* ══════════════════════════════════════════════════════════════════════════
   ACUSES: LEÍDO, ENTERADO Y SIN LEER
   ══════════════════════════════════════════════════════════════════════════ */

export const ESTADOS_ACUSE = ['SIN_LEER', 'LEIDO', 'ENTERADO'] as const;
export type EstadoDeAcuse = (typeof ESTADOS_ACUSE)[number];

export const ETIQUETA_ACUSE: Readonly<Record<EstadoDeAcuse, string>> = Object.freeze({
  SIN_LEER: 'Sin leer',
  LEIDO: 'Leído',
  ENTERADO: 'Enterado',
});

export interface AcuseDeDestinatario {
  leidoEn?: string | Date | null;
  enteradoEn?: string | Date | null;
}

/** Enterado gana a leído, y leído a sin leer. Un «enterado» sin lectura se lee como enterado: confirmar es leer. */
export function estadoDeAcuse(acuse: AcuseDeDestinatario): EstadoDeAcuse {
  if (acuse.enteradoEn) return 'ENTERADO';
  if (acuse.leidoEn) return 'LEIDO';
  return 'SIN_LEER';
}

export interface ConteoDeAcuses {
  total: number;
  sinLeer: number;
  /** Leyeron (incluye a quien además confirmó). */
  leidos: number;
  enterados: number;
  /** Si el comunicado pide confirmación: los que ya la dieron entre el total. Si no, 0. */
  pendientesDeConfirmar: number;
}

/**
 * Los conteos de la lista de acuses, calculados siempre igual en API, web y apps:
 * `sinLeer + leidos = total`, y `enterados ⊆ leidos`.
 */
export function contarAcuses(acuses: readonly AcuseDeDestinatario[], pideConfirmacion: boolean): ConteoDeAcuses {
  let leidos = 0;
  let enterados = 0;
  for (const a of acuses) {
    const estado = estadoDeAcuse(a);
    if (estado !== 'SIN_LEER') leidos += 1;
    if (estado === 'ENTERADO') enterados += 1;
  }
  return conteoDeTotales({ total: acuses.length, leidos, enterados }, pideConfirmacion);
}

/**
 * Los mismos conteos a partir de tres totales, para quien los saca con `count()` de la base en lugar de cargar
 * una fila por destinatario (un comunicado a todo el plantel son miles). Una sola fórmula para la API, la web y
 * las apps: `contarAcuses` también pasa por aquí.
 */
export function conteoDeTotales(
  totales: { total: number; leidos: number; enterados: number },
  pideConfirmacion: boolean,
): ConteoDeAcuses {
  const total = Math.max(0, totales.total);
  const leidos = Math.min(total, Math.max(0, totales.leidos));
  const enterados = Math.min(leidos, Math.max(0, totales.enterados));
  return {
    total,
    sinLeer: total - leidos,
    leidos,
    enterados,
    pendientesDeConfirmar: pideConfirmacion ? total - enterados : 0,
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   ADJUNTOS
   ══════════════════════════════════════════════════════════════════════════ */

/**
 * ¿Un adjunto de comunicado es PDF o imagen? El tipo ya salió de la firma de los bytes (no de la extensión):
 * `verificarArchivos` rechaza lo que no sea un tipo aceptado de entregas; esto lo acota a lo que Adam pidió.
 */
export function esAdjuntoDeComunicado(tipo: string): boolean {
  const t = tipo.toLowerCase();
  return t === 'application/pdf' || t.startsWith('image/');
}

/* ══════════════════════════════════════════════════════════════════════════
   MENSAJES DIRECTOS
   ══════════════════════════════════════════════════════════════════════════ */

export interface AlumnoDeLaFamilia {
  grupoId?: string | null;
  nivel?: NivelEscolar | string | null;
  programaId?: string | null;
}

/**
 * ¿Un maestro y una familia pueden escribirse? Sí si la familia tiene un alumno activo en un grupo que el
 * maestro atiende. La API pasa solo los alumnos activos del tutor y los grupos vigentes del maestro; si el
 * vínculo termina, el historial queda y solo se bloquea escribir.
 */
export function puedenConversar(
  grupoIdsQueAtiende: readonly string[],
  alumnosDeLaFamilia: readonly AlumnoDeLaFamilia[],
): boolean {
  return alumnosDeLaFamilia.some((a) => !!a.grupoId && grupoIdsQueAtiende.includes(a.grupoId));
}

export interface CuentaQueRevisa {
  rol: RolUsuario;
  rolReal?: RolUsuario | null;
}

/**
 * ¿Puede esta cuenta abrir las conversaciones reportadas? Administración (todo el plantel, decisión de Adam del
 * 06-12-2026), la dirección (la de verdad, con su recorte) y la rectoría, que entra «como» dirección. Ningún otro
 * papel.
 */
export function revisaConversacionesReportadas(cuenta: CuentaQueRevisa): boolean {
  const real = cuenta.rolReal ?? cuenta.rol;
  // ADMIN desde el 06-12-2026 (decisión de Adam): revisa todo el plantel, con la misma bitácora que la dirección.
  return real === 'ADMIN' || real === 'DIRECTOR' || real === 'RECTOR';
}

/**
 * ¿Cae esta conversación en el recorte de quien la revisa? La rectoría ve todas. Una dirección con nivel o
 * carrera, solo si algún alumno de la familia —o algún grupo del maestro— está dentro de su recorte; sin
 * asignación no ve ninguna.
 */
export function conversacionEnAlcance(
  cuenta: CuentaQueRevisa,
  alcance: AlcanceDireccion,
  datos: { alumnosDeLaFamilia: readonly AlumnoDeLaFamilia[]; gruposDelMaestro: readonly AlumnoDeLaFamilia[] },
): boolean {
  if (!revisaConversacionesReportadas(cuenta)) return false;
  if (!direccionConAlcance(cuenta)) return true;
  if (alcance.tipo === 'SIN_ASIGNAR') return false;
  if (alcance.tipo === 'TODO') return true;
  const dentro = (x: AlumnoDeLaFamilia) =>
    !!x.nivel && grupoEnAlcance(alcance, { nivel: x.nivel, programaId: x.programaId });
  return datos.alumnosDeLaFamilia.some(dentro) || datos.gruposDelMaestro.some(dentro);
}

/* ══════════════════════════════════════════════════════════════════════════
   CAMPO DE CONVERSACIÓN: LO QUE VE CADA LADO
   ══════════════════════════════════════════════════════════════════════════ */

export interface MensajeParaOcultar {
  creadoEn: string | Date;
  ocultoDocenteEn?: string | Date | null;
  ocultoTutorEn?: string | Date | null;
}

/**
 * ¿Ve este lado este mensaje? Nada se borra: un mensaje se oculta para quien lo ocultó, o porque ocultó la
 * conversación entera hasta cierta hora (`ocultaHasta`). El otro lado y la dirección que revisa un reporte lo
 * siguen viendo.
 */
export function mensajeVisibleParaLado(
  lado: LadoConversacion,
  mensaje: MensajeParaOcultar,
  ocultaHasta?: string | Date | null,
): boolean {
  const propio = lado === 'DOCENTE' ? mensaje.ocultoDocenteEn : mensaje.ocultoTutorEn;
  if (propio) return false;
  if (ocultaHasta && new Date(mensaje.creadoEn).getTime() <= new Date(ocultaHasta).getTime()) return false;
  return true;
}

/** El extracto de una línea para la lista de conversaciones y de comunicados. */
export function extractoDe(texto: string, maximo = 90): string {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  return limpio.length <= maximo ? limpio : `${limpio.slice(0, maximo - 1).trimEnd()}…`;
}

/** El día de un mensaje para agruparlos en burbujas por día, en la hora de México. */
export function claveDeDia(creadoEn: string | Date, zona = 'America/Mexico_City'): string {
  const fecha = new Date(creadoEn);
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(fecha);
  return partes; // AAAA-MM-DD
}
