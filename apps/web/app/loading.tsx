import { Skeleton, Stack } from '@mui/material';
import { FilaKpis, KpisEsqueleto, FilasEsqueleto, SoloLector } from '../components/ui';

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
    // `role="status"` y no solo `aria-live`: la región no tenía dentro más que
    // barras grises, así que anunciaba el vacío. Un lector de pantalla que
    // cambia de ruta se quedaba sin saber que la pantalla estaba cargando.
    <Stack spacing={3} role="status" aria-busy aria-live="polite">
      <SoloLector>Cargando la pantalla…</SoloLector>
      <Stack spacing={1}>
        {/* Mide lo que mide el `<h1>` de `<Pagina>` (`variant="h2"`), para que
            el título no empuje la página al aparecer. */}
        <Skeleton variant="text" width={220} sx={{ fontSize: 'var(--ae-texto-2xl)' }} />
        <Skeleton variant="text" width={340} />
      </Stack>
      <FilaKpis>
        <KpisEsqueleto />
      </FilaKpis>
      <FilasEsqueleto n={6} />
    </Stack>
  );
}
