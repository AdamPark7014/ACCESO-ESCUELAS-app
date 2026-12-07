import * as React from 'react';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';

import { EstadoVacio, Pagina } from '../ui';

/** Lo que ve quien abre una pantalla de universidad (por enlace viejo o a mano) en un colegio solo K-12. */
export function SinUniversidad({ titulo }: { titulo: string }) {
  return (
    <Pagina titulo={titulo}>
      <EstadoVacio
        icono={<SchoolIcon />}
        titulo="Esta escuela no tiene universidad"
        descripcion="Periodos, secciones, planes de estudio y citas de inscripción son de un nivel con oferta libre. Si van a abrir licenciatura, pidan a soporte de QuillSlate que agregue el nivel Universidad."
      />
    </Pagina>
  );
}
