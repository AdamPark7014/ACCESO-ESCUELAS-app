'use client';

import * as React from 'react';
import LockIcon from '@mui/icons-material/LockOutlined';

import { Cargando, EstadoVacio, Pagina, usePermisos } from '../../components/ui';
import { VistaAdministracion } from './_piezas/administracion';
import { VistaCaja } from './_piezas/caja';
import { VistaFamilia } from './_piezas/familia';

/**
 * Una ruta, tres personas: administración configura y ve el mes, caja cobra
 * en ventanilla, la familia (o el universitario) paga lo suyo. Cada vista
 * está escrita para una sola de ellas; el reparto se hace aquí.
 */
function Pantalla() {
  const p = usePermisos();
  if (p.puedeAdministrarColegiaturas) {
    return (
      <Pagina
        titulo="Colegiaturas"
        descripcion="Colegiaturas, inscripciones y demás cobros del colegio: cargos del mes, caja, becas, recargos y cobro en línea."
      >
        <VistaAdministracion />
      </Pagina>
    );
  }
  if (p.puedeCobrarColegiaturas) {
    return (
      <Pagina
        titulo="Caja"
        descripcion="Cobra en ventanilla: busca al alumno, marca lo que paga y registra el pago."
      >
        <VistaCaja />
      </Pagina>
    );
  }
  if (p.puedePagarColegiaturas) return <VistaFamilia />;
  return (
    <Pagina titulo="Colegiaturas">
      <EstadoVacio
        icono={<LockIcon />}
        titulo="Tu cuenta no ve las colegiaturas"
        descripcion="Los cobros del colegio los llevan administración y caja."
      />
    </Pagina>
  );
}

export default function ColegiaturasPage() {
  // `useSearchParams` (vuelta de la pasarela) exige un límite de suspense.
  return (
    <React.Suspense fallback={<Cargando etiqueta="Cargando colegiaturas…" alto={320} />}>
      <Pantalla />
    </React.Suspense>
  );
}
