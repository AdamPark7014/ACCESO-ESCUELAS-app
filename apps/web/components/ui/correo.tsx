import * as React from 'react';

/**
 * Un correo que, si no cabe, se parte antes de la arroba y en ningún otro
 * sitio: «martha.rodriguez2» / «@familia.sim.quillslate.com». Partido a la
 * mitad de una palabra no se lee, y sin partir se sale de la tarjeta en un
 * teléfono de 360 px (capataz, 03-12-2026).
 */
export function Correo({ correo }: { correo: string }) {
  const arroba = correo.indexOf('@');
  if (arroba <= 0) return <span style={{ whiteSpace: 'nowrap' }}>{correo}</span>;
  return (
    <>
      <span style={{ whiteSpace: 'nowrap' }}>{correo.slice(0, arroba)}</span>
      <wbr />
      <span style={{ whiteSpace: 'nowrap' }}>{correo.slice(arroba)}</span>
    </>
  );
}
