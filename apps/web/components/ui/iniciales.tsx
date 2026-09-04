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

export interface PropsIniciales {
  nombre: string;
  /** Diámetro en px. 32 en listas, 40 en el menú de cuenta, 64 en fichas. */
  tamano?: number;
  sx?: SxProps<Theme>;
}

export function Iniciales({ nombre, tamano = 40, sx }: PropsIniciales) {
  const fondo = colorDeNombre(nombre || '?');
  return (
    <Avatar
      // El nombre ya suele estar escrito al lado; repetirlo hace que el lector
      // de pantalla lo diga dos veces. Si no lo está, quien use el componente
      // pasa un aria-label por sx… no: mejor mantenerlo decorativo y que la
      // pantalla ponga el nombre en texto, que es lo correcto de todas formas.
      aria-hidden
      sx={{
        width: tamano,
        height: tamano,
        bgcolor: fondo,
        color: colorLegibleSobre(fondo),
        fontSize: Math.round(tamano * 0.4),
        fontWeight: 700,
        ...sx,
      }}
    >
      {inicialesDe(nombre || '?')}
    </Avatar>
  );
}
