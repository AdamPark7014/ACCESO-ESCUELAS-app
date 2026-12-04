'use client';

import * as React from 'react';
import { Avatar, type SxProps, type Theme } from '@mui/material';
import { colorLegibleSobre, hslARgb, rgbAHex } from '@escuela/diseno';

/**
 * Avatar de iniciales sobre un color derivado del nombre.
 *
 * ── Por qué NO recibe una prop `foto` ──
 *
 * Esta plataforma no guarda fotografías de menores. No es una limitación
 * técnica pendiente de resolver: es el diseño. La plantilla facial vive en
 * Hik-Connect y aquí solo queda `hctPersonId` y la fecha de enrolamiento
 * (ADR: nunca persistir `photoData`). Bajo la LFPDPPP, el dato biométrico de
 * un menor exige consentimiento por escrito del tutor y minimización; un
 * caché de caritas en el panel escolar convierte cada respaldo de la base en
 * un incidente que hay que notificar.
 *
 * Por eso este componente no tiene por dónde recibir una imagen. Si alguna
 * pantalla necesita distinguir a dos alumnos de un vistazo, el color y las
 * iniciales bastan; si de verdad hace falta más, se añade la matrícula, no
 * una foto.
 *
 * El color sale del nombre —el mismo nombre da siempre el mismo color, así
 * que la lista es reconocible entre visitas— y se genera en la franja oscura
 * de luminosidad a propósito: es el único rango donde el texto blanco encima
 * cumple 4.5:1 para cualquier tono de la rueda. Hay una franja media donde
 * NINGÚN color de texto se lee, y `contraste.spec.ts` la documenta.
 */

/** Hash estable y barato. No es criptografía: solo tiene que repartir. */
function hash(texto: string): number {
  let h = 0;
  for (let i = 0; i < texto.length; i++) {
    h = (h << 5) - h + texto.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h);
}

export function colorDeNombre(nombre: string): string {
  const h = hash(nombre.trim().toLowerCase());
  return rgbAHex(
    hslARgb({
      h: (h % 360) / 360,
      // Saturación media-alta: los pasteles se confunden entre sí en una
      // lista de treinta alumnos.
      s: 0.42 + ((h >> 8) % 18) / 100,
      // Franja segura: por encima de 0.30 deja de cumplir AA con texto encima.
      l: 0.22 + ((h >> 16) % 8) / 100,
    }),
  );
}

export function inicialesDe(nombre: string): string {
  const partes = nombre
    // Las anotaciones entre paréntesis no son parte del nombre. Un puesto
    // como «Vigilancia (turno matutino)» daba «V(»: el paréntesis pasaba el
    // filtro por tener más de un carácter y acababa dibujado en el círculo.
    .replace(/\([^)]*\)/g, ' ')
    .trim()
    .split(/\s+/)
    // Y por si el nombre trae guiones o comillas sueltas, se recorta lo que
    // no sea letra antes de mirar la inicial.
    .map((p) => p.replace(/^[^\p{L}]+/u, ''))
    .filter((p) => p.length > 1 || /^[A-ZÁÉÍÓÚÑ]/i.test(p));
  if (partes.length === 0) return '?';
  // Nombre + primer apellido. En México el segundo apellido es habitual y
  // tres letras en un círculo de 36 px no se leen.
  const primera = partes[0]![0] ?? '';
  const segunda = partes.length > 1 ? (partes[1]![0] ?? '') : '';
  return (primera + segunda).toUpperCase();
}

/* ── Por qué esto se memoriza y por qué el color no pasa por `sx` ─────────
 *
 * Este avatar sale en cada fila de cada tabla del panel —veinte sitios— y en
 * la caseta. Medido en el padrón con 400 alumnos: escribir «martinez» en el
 * buscador costaba 1,5 s de tareas largas, y **930 ms de eso era repintar las
 * 225 celdas visibles**. Cada avatar hacía, por render y por fila:
 *
 *   · `colorDeNombre` — hash del nombre y conversión HSL→RGB→hex.
 *   · `colorLegibleSobre` — dos razones de contraste para elegir tinta.
 *   · `inicialesDe` — tres expresiones regulares, una con propiedad Unicode.
 *   · un `sx` cuyo `bgcolor` **es distinto para cada alumno**.
 *
 * Lo último es lo caro de verdad. `sx` pasa por emotion, que serializa el
 * objeto, calcula un hash e inyecta una clase CSS. Con un color por nombre eso
 * es una clase nueva por alumno, y la caché de emotion no puede ayudar porque
 * ningún par de alumnos comparte regla. Un panel con cuatrocientos niños
 * llegaba a cuatrocientas reglas inyectadas.
 *
 * Las dos correcciones:
 *
 * 1. **Lo derivado del nombre se calcula una vez.** El mismo nombre da siempre
 *    el mismo color —esa es la gracia del componente—, así que el resultado se
 *    guarda. La caché tiene tope: un plantel tiene cientos de nombres, no
 *    infinitos, pero una lista de bitácora con correos sí puede crecer.
 * 2. **El color va en `style`, no en `sx`.** Lo que cambia por alumno no tiene
 *    por qué pasar por el serializador de CSS-en-JS: `style` lo pone en el
 *    atributo y se acabó. En `sx` se queda solo lo que llega de fuera.
 *
 * Ojo con la segunda: un `style` en línea gana a cualquier clase, así que un
 * `sx={{ bgcolor: ... }}` de quien llame ya no tendría efecto sobre el fondo.
 * Hoy ninguno de los veinte lo hace —pasan `mt`, `flexShrink` y `opacity`— y
 * si alguno lo necesitara, el sitio correcto es una prop propia, no colarse
 * por el estilo. */

/** Tope de la caché. Por encima se vacía entera: es un caché, no un registro. */
const TOPE_CACHE = 512;
const cache = new Map<string, { fondo: string; tinta: string; iniciales: string }>();

function visualDe(nombre: string) {
  const previo = cache.get(nombre);
  if (previo) return previo;
  const fondo = colorDeNombre(nombre);
  const calculado = { fondo, tinta: colorLegibleSobre(fondo), iniciales: inicialesDe(nombre) };
  if (cache.size >= TOPE_CACHE) cache.clear();
  cache.set(nombre, calculado);
  return calculado;
}

export interface PropsIniciales {
  nombre: string;
  /** Diámetro en px. 32 en listas, 40 en el menú de cuenta, 64 en fichas. */
  tamano?: number;
  sx?: SxProps<Theme>;
}

function InicialesBase({ nombre, tamano = 40, sx }: PropsIniciales) {
  const { fondo, tinta, iniciales } = visualDe(nombre || '?');
  const estilo = React.useMemo(
    () => ({
      width: tamano,
      height: tamano,
      backgroundColor: fondo,
      color: tinta,
      // Del peldaño de la escala (12, 14, 16 o 22 px) más cercano a 0.4 × el diámetro, no del número crudo:
      // 28 px daba 11 y 32 daba 13, tamaños que no existen en el sistema (capataz: máximo cinco tamaños).
      fontSize: tamano <= 34 ? 12 : tamano <= 44 ? 14 : tamano <= 52 ? 16 : 22,
      fontWeight: 700,
    }),
    [tamano, fondo, tinta],
  );

  return (
    <Avatar
      // El nombre ya suele estar escrito al lado; repetirlo hace que el lector
      // de pantalla lo diga dos veces. Si no lo está, quien use el componente
      // pasa un aria-label por sx… no: mejor mantenerlo decorativo y que la
      // pantalla ponga el nombre en texto, que es lo correcto de todas formas.
      aria-hidden
      style={estilo}
      sx={sx}
    >
      {iniciales}
    </Avatar>
  );
}

/**
 * Memoizado porque en una tabla se monta una vez por fila y sus props son dos
 * valores sueltos —un nombre y un número—, que es el caso en que la
 * comparación superficial de `memo` acierta siempre.
 */
export const Iniciales = React.memo(InicialesBase);
