/**
 * El formulario de «Nuevo comunicado»: límites, validación, adjuntos y destinos, sin React.
 *
 * El servidor valida todo otra vez (tamaño, tipo real por la firma de los bytes, antivirus, alcance del cargo). Esto
 * existe para decirlo antes de subir 25 MB y para que el botón de enviar no se quede mudo.
 */

import {
  LIMITES_COMUNICADO,
  esAdjuntoDeComunicado,
  etiquetaDeDestino,
  type TipoDestinoComunicado,
} from '@escuela/dominio';
import type { DestinoParaEnviar, DestinosDisponibles } from '../../../lib/api-mensajes';
import { tamanoLegible } from '../../../lib/formato';

/** Lo mismo que `MAX_BYTES_ARCHIVO` de la API: 25 MB por archivo. */
export const MAX_BYTES_ADJUNTO = 25 * 1024 * 1024;

/** Para el `accept` del selector de archivos: PDF o imagen. */
export const ACEPTA_ADJUNTOS = 'application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.heic,.gif';

/* ── Adjuntos ──────────────────────────────────────────────────────────── */

export interface ArchivoMinimo {
  name: string;
  size: number;
  type: string;
}

const TIPO_POR_EXTENSION: Readonly<Record<string, string>> = Object.freeze({
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  gif: 'image/gif',
});

/** El tipo que declara el navegador, o el que dice la extensión si el navegador no lo sabe (pasa con .heic). */
export function tipoDeArchivo(f: Pick<ArchivoMinimo, 'name' | 'type'>): string {
  if (f.type) return f.type;
  const ext = f.name.toLowerCase().split('.').pop() ?? '';
  return TIPO_POR_EXTENSION[ext] ?? '';
}

/** Por qué este archivo no se puede adjuntar, o `null` si puede ir. */
export function motivoDeRechazo(f: ArchivoMinimo): string | null {
  if (f.size <= 0) return `«${f.name}» está vacío.`;
  if (!esAdjuntoDeComunicado(tipoDeArchivo(f))) return `«${f.name}» no es un PDF ni una imagen.`;
  if (f.size > MAX_BYTES_ADJUNTO) {
    return `«${f.name}» pesa ${tamanoLegible(f.size)} y el máximo es ${tamanoLegible(MAX_BYTES_ADJUNTO)}.`;
  }
  return null;
}

export interface ResultadoDeAgregar<T extends ArchivoMinimo> {
  lista: T[];
  rechazados: Array<{ nombre: string; motivo: string }>;
}

/**
 * Suma archivos a la lista sin pasarse de 5, saltando los repetidos (mismo nombre y peso) y diciendo por qué se
 * dejó fuera cada uno que no entró.
 */
export function agregarArchivos<T extends ArchivoMinimo>(
  actuales: readonly T[],
  nuevos: readonly T[],
  maximo: number = LIMITES_COMUNICADO.adjuntos,
): ResultadoDeAgregar<T> {
  const lista = [...actuales];
  const rechazados: Array<{ nombre: string; motivo: string }> = [];
  for (const f of nuevos) {
    const motivo = motivoDeRechazo(f);
    if (motivo) {
      rechazados.push({ nombre: f.name, motivo });
      continue;
    }
    if (lista.some((x) => x.name === f.name && x.size === f.size)) {
      rechazados.push({ nombre: f.name, motivo: `«${f.name}» ya está en la lista.` });
      continue;
    }
    if (lista.length >= maximo) {
      rechazados.push({ nombre: f.name, motivo: `Un comunicado admite hasta ${maximo} adjuntos.` });
      continue;
    }
    lista.push(f);
  }
  return { lista, rechazados };
}

/* ── Destinos ──────────────────────────────────────────────────────────── */

export interface OpcionDeDestino {
  /** `PLANTEL`, `NIVEL:PRIMARIA`, `GRUPO:<id>`… única en la lista. */
  clave: string;
  tipo: TipoDestinoComunicado;
  /** El encabezado de la sección donde se agrupa en el selector. */
  seccion: string;
  etiqueta: string;
  destino: DestinoParaEnviar;
}

export const SECCION_DE_TIPO: Readonly<Record<TipoDestinoComunicado, string>> = Object.freeze({
  PLANTEL: 'Todo el colegio',
  NIVEL: 'Niveles',
  PROGRAMA: 'Carreras',
  GRUPO: 'Grupos',
  CURSO: 'Cursos',
});

const ORDEN_DE_TIPOS: readonly TipoDestinoComunicado[] = ['PLANTEL', 'NIVEL', 'PROGRAMA', 'GRUPO', 'CURSO'];

export const CLAVE_PLANTEL = 'PLANTEL';

/**
 * Las opciones del selector de destinos, en orden de sección (el `Autocomplete` agrupa por vecinos). Solo lo que el
 * servidor ofreció: este cargo no puede elegir nada más.
 */
export function opcionesDeDestinos(d: DestinosDisponibles): OpcionDeDestino[] {
  const o: OpcionDeDestino[] = [];
  if (d.puedePlantel) {
    o.push({
      clave: CLAVE_PLANTEL,
      tipo: 'PLANTEL',
      seccion: SECCION_DE_TIPO.PLANTEL,
      etiqueta: etiquetaDeDestino({ tipo: 'PLANTEL' }),
      destino: { tipo: 'PLANTEL' },
    });
  }
  for (const n of d.niveles) {
    o.push({
      clave: `NIVEL:${n.nivel}`,
      tipo: 'NIVEL',
      seccion: SECCION_DE_TIPO.NIVEL,
      etiqueta: n.etiqueta || etiquetaDeDestino({ tipo: 'NIVEL', nivel: n.nivel }),
      destino: { tipo: 'NIVEL', nivel: n.nivel },
    });
  }
  for (const p of d.programas) {
    o.push({
      clave: `PROGRAMA:${p.id}`,
      tipo: 'PROGRAMA',
      seccion: SECCION_DE_TIPO.PROGRAMA,
      etiqueta: etiquetaDeDestino({ tipo: 'PROGRAMA', programaNombre: p.nombre }),
      destino: { tipo: 'PROGRAMA', programaId: p.id },
    });
  }
  for (const g of d.grupos) {
    o.push({
      clave: `GRUPO:${g.id}`,
      tipo: 'GRUPO',
      seccion: SECCION_DE_TIPO.GRUPO,
      etiqueta: etiquetaDeDestino({ tipo: 'GRUPO', grupoNombre: g.nombre }),
      destino: { tipo: 'GRUPO', grupoId: g.id },
    });
  }
  for (const c of d.cursos) {
    o.push({
      clave: `CURSO:${c.id}`,
      tipo: 'CURSO',
      seccion: SECCION_DE_TIPO.CURSO,
      etiqueta: etiquetaDeDestino({ tipo: 'CURSO', cursoNombre: c.nombre, grupoNombre: c.grupoNombre }),
      destino: { tipo: 'CURSO', cursoId: c.id },
    });
  }
  return o.sort((a, b) => ORDEN_DE_TIPOS.indexOf(a.tipo) - ORDEN_DE_TIPOS.indexOf(b.tipo));
}

/** ¿Hay algo que elegir? Una dirección sin asignar o un maestro sin grupos recibe un selector vacío. */
export const hayDondeElegir = (d: DestinosDisponibles): boolean =>
  d.puedePlantel || d.niveles.length > 0 || d.programas.length > 0 || d.grupos.length > 0 || d.cursos.length > 0;

/**
 * «Todo el colegio» ya incluye a todos los demás: si se elige, se quedan solo él (y si ya estaba y se elige otro,
 * se quita el plantel). Evita mandar un comunicado con destinos que se pisan.
 */
export function normalizarSeleccion(claves: readonly string[], agregada?: string): string[] {
  const unicas = [...new Set(claves)];
  if (!unicas.includes(CLAVE_PLANTEL)) return unicas;
  if (unicas.length === 1) return unicas;
  // Hay plantel y algo más: lo último que eligió la persona manda.
  return agregada === CLAVE_PLANTEL ? [CLAVE_PLANTEL] : unicas.filter((c) => c !== CLAVE_PLANTEL);
}

/** Los destinos tal como los pide el servidor, en el orden en que se eligieron. Una clave desconocida se ignora. */
export function destinosParaEnviar(claves: readonly string[], opciones: readonly OpcionDeDestino[]): DestinoParaEnviar[] {
  const porClave = new Map(opciones.map((o) => [o.clave, o]));
  return claves.flatMap((c) => {
    const o = porClave.get(c);
    return o ? [o.destino] : [];
  });
}

/* ── Validación ────────────────────────────────────────────────────────── */

export interface BorradorDeComunicado {
  titulo: string;
  cuerpo: string;
  destinos: readonly string[];
  archivos: readonly ArchivoMinimo[];
}

export interface ErroresDeComunicado {
  titulo?: string;
  cuerpo?: string;
  destinos?: string;
  archivos?: string;
}

export interface ValidacionDeComunicado {
  valido: boolean;
  errores: ErroresDeComunicado;
}

/** Los mismos límites del servidor: título 160, cuerpo 5000, 1 a 20 destinos, hasta 5 archivos válidos. */
export function validarComunicado(b: BorradorDeComunicado): ValidacionDeComunicado {
  const errores: ErroresDeComunicado = {};
  const titulo = b.titulo.trim();
  const cuerpo = b.cuerpo.trim();
  if (!titulo) errores.titulo = 'Escribe el título del comunicado.';
  else if (titulo.length > LIMITES_COMUNICADO.titulo) {
    errores.titulo = `El título admite hasta ${LIMITES_COMUNICADO.titulo} caracteres: quita ${titulo.length - LIMITES_COMUNICADO.titulo}.`;
  }
  if (!cuerpo) errores.cuerpo = 'Escribe el comunicado.';
  else if (cuerpo.length > LIMITES_COMUNICADO.cuerpo) {
    errores.cuerpo = `El comunicado admite hasta ${LIMITES_COMUNICADO.cuerpo} caracteres: quita ${cuerpo.length - LIMITES_COMUNICADO.cuerpo}.`;
  }
  if (b.destinos.length === 0) errores.destinos = 'Elige a quién va el comunicado.';
  else if (b.destinos.length > LIMITES_COMUNICADO.destinos) {
    errores.destinos = `Un comunicado admite hasta ${LIMITES_COMUNICADO.destinos} destinos.`;
  }
  if (b.archivos.length > LIMITES_COMUNICADO.adjuntos) {
    errores.archivos = `Un comunicado admite hasta ${LIMITES_COMUNICADO.adjuntos} adjuntos.`;
  } else {
    const malo = b.archivos.map(motivoDeRechazo).find((m) => m !== null);
    if (malo) errores.archivos = malo;
  }
  return { valido: Object.keys(errores).length === 0, errores };
}

/** Si el borrador ya tiene algo escrito, para avisar antes de salir de la pantalla. */
export const tieneContenido = (b: BorradorDeComunicado): boolean =>
  b.titulo.trim().length > 0 || b.cuerpo.trim().length > 0 || b.archivos.length > 0 || b.destinos.length > 0;
