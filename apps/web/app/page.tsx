'use client';

import * as React from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
  Snackbar,
  Alert,
} from '@mui/material';
import Link from 'next/link';
import { EstadoConexion } from '../components/estado-conexion';
import { api, type Sitio } from '../lib/api';
import { useUsuario } from '../components/sesion-guard';

export default function Panel() {
  const usuario = useUsuario();
  // El servidor manda: esto solo evita ofrecer un botón que daría 403.
  const puedeAbrir =
    usuario?.rol !== 'RECEPCION' && usuario?.rol !== 'TUTOR' && usuario?.rol !== 'DOCENTE';
  const [sitios, setSitios] = React.useState<Sitio[]>([]);
  const [aviso, setAviso] = React.useState<{ txt: string; tipo: 'success' | 'error' } | null>(null);

  React.useEffect(() => {
    if (usuario?.rol === 'TUTOR') return;
    api.sitios().then(setSitios).catch(() => setSitios([]));
  }, [usuario?.rol]);

  async function abrir(puertaId: string, nombre: string) {
    try {
      await api.abrirPuerta([puertaId]);
      setAviso({ txt: `Se envió la apertura de ${nombre}`, tipo: 'success' });
    } catch (e) {
      setAviso({ txt: (e as Error).message, tipo: 'error' });
    }
  }

  if (usuario?.rol === 'TUTOR') {
    return (
      <Stack spacing={2}>
        <Typography variant="h4">Portal familia</Typography>
        <Typography variant="body1">
          Hola{usuario.nombre ? `, ${usuario.nombre}` : ''}. Usa el menú Familia para ver a tus
          hijos, consentimientos y avisos.
        </Typography>
        <Button variant="contained" component={Link} href="/familia">
          Ir a mi familia
        </Button>
      </Stack>
    );
  }

  return (
    <Stack spacing={3}>
      <Typography variant="h4">Panel</Typography>

      <EstadoConexion />

      {sitios.length === 0 && (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="body2" color="text.secondary">
              Todavía no hay sitios sincronizados. Corre la sincronización:
              <br />
              <code>POST /api/plataforma/sitios/&lt;tenantId&gt;/sincronizar</code>
            </Typography>
          </CardContent>
        </Card>
      )}

      {sitios.map((s) => (
        <Card key={s.id} variant="outlined">
          <CardContent>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
              <Typography variant="h6">{s.nombre}</Typography>
              <Chip size="small" label={`${s.puertas.length} puertas`} />
            </Stack>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              {s.puertas.map((p) => (
                <Button
                  key={p.id}
                  variant="outlined"
                  disabled={!puedeAbrir}
                  onClick={() => abrir(p.id, p.nombre)}
                >
                  Abrir {p.nombre}
                </Button>
              ))}
            </Stack>
          </CardContent>
        </Card>
      ))}

      <Snackbar
        open={Boolean(aviso)}
        autoHideDuration={4000}
        onClose={() => setAviso(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={aviso?.tipo ?? 'success'}>{aviso?.txt}</Alert>
      </Snackbar>
    </Stack>
  );
}
