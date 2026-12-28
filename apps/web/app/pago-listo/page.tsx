import type { Metadata } from 'next';
import { EntradaPublica } from '../../components/entrada-publica';

export const metadata: Metadata = { title: 'Regresa a la app' };

/**
 * El regreso de la pasarela a quien pagó desde la app. Se abre sin sesión (`lib/rutas-publicas.ts`): en el navegador
 * del celular el papá no ha entrado, y mandarlo a Cobranza le pedía la contraseña justo después de pagar.
 *
 * No afirma que el cobro entró: la dirección la puede escribir cualquiera. Quien lo confirma es la app, preguntándole
 * al servidor.
 */
export default function PagoListoPage({ searchParams }: { searchParams: { pago?: string } }) {
  const pago = searchParams.pago;
  const sinCobro = pago === 'cancel' || pago === 'cancelado' || pago === 'fail' || pago === 'fallo';
  const enCamino = pago === 'pending' || pago === 'pendiente';
  return (
    <EntradaPublica
      titulo={sinCobro ? 'No se completó el pago' : 'Regresa a la app'}
      descripcion={
        sinCobro
          ? 'Regresa a la app para intentarlo de nuevo cuando quieras.'
          : enCamino
            ? 'Tu pago está en camino. Cuando se acredite, la app lo mostrará como pagado.'
            : 'Ya puedes cerrar esta página. La app te dice en unos segundos si tu pago quedó.'
      }
    >
      {null}
    </EntradaPublica>
  );
}
