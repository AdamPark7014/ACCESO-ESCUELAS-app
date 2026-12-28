'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';

import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import { useUsuario } from '../../components/sesion-guard';
import { Cargando, EstadoVacio, IrAlInicio, Pagina, usePermisos } from '../../components/ui';
import { Administracion } from './_piezas/administracion';

/**
 * La familia paga todo en `/colegiaturas` («Pagos»). La pasarela de la cuota y los avisos ya enviados siguen
 * apuntando aquí, así que se conserva lo que traiga la dirección (`?pago=ok&cargo=…`).
 */
function AlaPantallaDePagos() {
  const router = useRouter();
  const parametros = useSearchParams().toString();
  React.useEffect(() => {
    router.replace(parametros ? `/colegiaturas?${parametros}` : '/colegiaturas');
  }, [router, parametros]);
  return <Cargando etiqueta="Abriendo tus pagos…" alto={240} />;
}

/** La cobranza del colegio. Cada vista se escribe para una sola persona: el reparto se hace aquí. */
export function PantallaCobranza() {
  const permisos = usePermisos();
  const usuario = useUsuario();

  if (permisos.esTutor) return <AlaPantallaDePagos />;

  // RECEPCION no está en `PagosController`: la API le responde 403 en
  // `/cobranza/cargos`. El menú tampoco le ofrece Cobranza, así que solo se
  // llega aquí escribiendo la dirección, y entonces se le lleva a su inicio.
  if (!permisos.puedeVerCargos) {
    // Una dirección sin nivel ni carrera asignados no ve ningún adeudo hasta que se le asigne uno.
    const sinAsignar = usuario?.rol === 'DIRECTOR' && usuario.direccionAlcance === 'SIN_ASIGNAR';
    if (!sinAsignar) return <IrAlInicio />;
    return (
      <Pagina titulo="Cobranza">
        <EstadoVacio
          icono={<AccountTreeIcon />}
          titulo="Falta asignarte un nivel"
          descripcion={MENSAJE_DIRECCION_SIN_ALCANCE}
        />
      </Pagina>
    );
  }

  return <Administracion />;
}
