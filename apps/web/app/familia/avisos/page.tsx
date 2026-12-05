'use client';

import Link from 'next/link';
import { Button } from '@mui/material';

import { portalFamilia } from '../../../lib/api';
import { BandejaDeAvisos } from './_piezas/bandeja';
import { enlaceDeAviso } from './_piezas/destino';

/**
 * Los avisos de la familia. La pantalla es la bandeja que comparte con el alumno (`_piezas/bandeja.tsx`);
 * aquí solo se dice de dónde salen los avisos (el portal de la familia), a dónde lleva cada uno y qué dice el
 * vacío.
 */
export default function AvisosDeFamiliaPage() {
  return (
    <BandejaDeAvisos
      cargar={(tenantId) => portalFamilia.avisos(tenantId)}
      marcarLeido={(tenantId, id) => portalFamilia.marcarAvisoLeido(tenantId, id)}
      enlaceDe={enlaceDeAviso}
      conCanales
      migas={
        <Link href="/familia" style={{ color: 'var(--ae-enlace)' }}>
          Mi familia
        </Link>
      }
      accionesPrevias={
        <Button component={Link} href="/familia/preferencias" variant="text">
          Canales
        </Button>
      }
      vacioTodos={{
        descripcion:
          'El colegio te avisará por aquí cuando tus hijos entren o salgan, cuando haya una tarea nueva o un pago pendiente.',
        volver: { href: '/familia', etiqueta: 'Volver al inicio' },
      }}
    />
  );
}
