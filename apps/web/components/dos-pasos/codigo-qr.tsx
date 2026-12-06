'use client';

import * as React from 'react';

/**
 * Dibuja una matriz de `lib/qr.ts` como SVG.
 *
 * Siempre negro sobre blanco y con 4 módulos de margen en blanco (la «zona de silencio» de la norma): un lector no
 * decodifica un QR claro sobre fondo oscuro ni sin margen, así que NO sigue el tema del panel. Una sola `<path>` con
 * una tira por cada racha de módulos oscuros: ligero y nítido a cualquier zoom.
 */
export function CodigoQr({
  matriz,
  tamano = 224,
  descripcion,
}: {
  matriz: boolean[][];
  tamano?: number;
  descripcion: string;
}) {
  const margen = 4;
  const n = matriz.length;
  const total = n + margen * 2;
  const trazo = React.useMemo(() => {
    const partes: string[] = [];
    matriz.forEach((fila, y) => {
      let x = 0;
      while (x < n) {
        if (!fila[x]) {
          x += 1;
          continue;
        }
        let largo = 0;
        while (x + largo < n && fila[x + largo]) largo += 1;
        partes.push(`M${x + margen} ${y + margen}h${largo}v1h-${largo}z`);
        x += largo;
      }
    });
    return partes.join('');
  }, [matriz, n]);

  return (
    <svg
      role="img"
      aria-label={descripcion}
      viewBox={`0 0 ${total} ${total}`}
      width={tamano}
      height={tamano}
      shapeRendering="crispEdges"
      style={{ display: 'block', maxWidth: '100%', height: 'auto', borderRadius: 8, border: '1px solid var(--ae-borde)' }}
    >
      <rect width={total} height={total} fill="#ffffff" />
      <path d={trazo} fill="#000000" />
    </svg>
  );
}
