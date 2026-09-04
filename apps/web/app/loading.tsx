import { Skeleton, Stack } from '@mui/material';
import { FilaKpis, KpisEsqueleto, FilasEsqueleto } from '../components/ui';

/**
 * Carga a nivel de ruta. Next lo muestra mientras el segmento se resuelve.
 *
 * Es deliberadamente genérico —encabezado, cuatro indicadores y unas filas—
 * porque tiene que servir para dieciséis pantallas distintas. Si una pantalla
 * concreta tiene una forma muy propia, puede poner su propio `loading.tsx` en
 * su carpeta; este es el respaldo.
 *
 * Un esqueleto y no una rueda: además de decir «espera», reserva el hueco, así
 * que cuando llegan los datos no salta nada de sitio.
 */
export default function Cargando() {
  return (
    <Stack spacing={3} aria-busy aria-live="polite">
      <Stack spacing={1}>
        <Skeleton variant="text" width={220} sx={{ fontSize: '1.75rem' }} />
        <Skeleton variant="text" width={340} />
      </Stack>
      <FilaKpis>
        <KpisEsqueleto />
      </FilaKpis>
      <FilasEsqueleto n={6} />
    </Stack>
  );
}
