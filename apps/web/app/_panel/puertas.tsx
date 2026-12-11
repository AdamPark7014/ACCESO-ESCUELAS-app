'use client';

import * as React from 'react';
import { Box, Button, Card, CardContent, Chip, Divider, Stack, Typography } from '@mui/material';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import Link from 'next/link';

import { Cargando, EstadoError, EstadoVacio, Seccion, useAviso, useConfirmar } from '../../components/ui';
import { api, type Sitio } from '../../lib/api';

/**
 * Abrir una puerta a distancia: la acción secundaria de la portada, y con confirmación.
 *
 * Se pide a sí misma el inventario: lo ve quien puede abrir puertas y a nadie más se le pregunta,
 * así que no deja un 403 en la consola de ningún rol. Va al final de la portada a propósito: es para
 * cuando alguien se queda fuera, no para lo de todos los días.
 */
export function PuertasADistancia({ puedeHacerOnboarding }: { puedeHacerOnboarding: boolean }) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [sitios, setSitios] = React.useState<Sitio[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [intento, setIntento] = React.useState(0);
  const [abriendo, setAbriendo] = React.useState<string | null>(null);

  React.useEffect(() => {
    let vivo = true;
    api.sitios().then(
      (s) => {
        if (!vivo) return;
        setSitios(s);
        setError(null);
      },
      (e: unknown) => vivo && setError(e),
    );
    return () => {
      vivo = false;
    };
  }, [intento]);

  async function abrir(puertaId: string, nombre: string, sitio: string) {
    const r = await confirmar({
      titulo: `¿Abrir ${nombre}?`,
      descripcion: (
        <>
          Se manda la orden de apertura a <strong>{nombre}</strong>, en {sitio}. La puerta se abre físicamente y
          cualquiera que esté delante puede pasar.
        </>
      ),
      advertencia: 'Queda registrado en la bitácora con tu usuario y la hora.',
      textoConfirmar: 'Abrir la puerta',
    });
    if (!r.confirmado) return;

    setAbriendo(puertaId);
    try {
      await api.abrirPuerta([puertaId]);
      aviso.exito(`Se envió la apertura de ${nombre}.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setAbriendo(null);
    }
  }

  const total = sitios?.reduce((n, s) => n + s.puertas.length, 0) ?? 0;

  return (
    <Seccion
      titulo="Abrir una puerta a distancia"
      descripcion="Para cuando alguien se queda fuera."
      acciones={
        <Button component={Link} href="/acceso" size="small">
          Ir a Acceso
        </Button>
      }
    >
      {sitios === null && error === null && <Cargando etiqueta="Buscando puertas…" alto={60} />}
      {error != null && <EstadoError error={error} onReintentar={() => setIntento((n) => n + 1)} />}

      {sitios !== null && total === 0 && (
        <EstadoVacio
          titulo="Todavía no hay puertas en el inventario"
          descripcion="Las puertas se copian de Hik-Connect. Hasta entonces no hay nada que abrir desde aquí."
          icono={<DoorIcon />}
          accion={
            puedeHacerOnboarding ? (
              <Button variant="outlined" component={Link} href="/onboarding">
                Traer las puertas
              </Button>
            ) : (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Lo hace dirección desde el alta del colegio.
              </Typography>
            )
          }
        />
      )}

      {sitios !== null && total > 0 && (
        <Card>
          <CardContent>
            <Stack spacing={2} divider={<Divider flexItem />}>
              {sitios.map((s) => (
                <Box key={s.id}>
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                    <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
                      {s.nombre}
                    </Typography>
                    <Chip
                      size="small"
                      variant="outlined"
                      label={s.puertas.length === 1 ? '1 puerta' : `${s.puertas.length} puertas`}
                    />
                  </Stack>
                  {/* En el teléfono, una debajo de otra y del mismo ancho (capataz: «botones apilados desparejos»);
                      desde 600 px, en fila. */}
                  <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ flexWrap: 'wrap', gap: 1 }}>
                    {s.puertas.map((p) => (
                      <Button
                        key={p.id}
                        variant="outlined"
                        startIcon={<DoorIcon />}
                        sx={{ justifyContent: { xs: 'flex-start', sm: 'center' }, textAlign: 'left' }}
                        disabled={abriendo === p.id}
                        onClick={() => void abrir(p.id, p.nombre, s.nombre)}
                      >
                        {abriendo === p.id ? 'Abriendo…' : p.nombre}
                      </Button>
                    ))}
                  </Stack>
                </Box>
              ))}
            </Stack>
          </CardContent>
        </Card>
      )}
    </Seccion>
  );
}
