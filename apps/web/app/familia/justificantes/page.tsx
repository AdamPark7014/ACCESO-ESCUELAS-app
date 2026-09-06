'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined';
import Link from 'next/link';
import type { HijoPortalFamilia } from '@escuela/dominio';
import { justificantesEscolares, portalFamilia, type Justificante } from '../../../lib/api';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  useAviso,
  usePermisos,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { fechaEscolarDeHoy } from '../../../lib/reloj';

const MS_DIA = 86_400_000;
const MAX_DIAS_TUTOR = 5;
const RETROACTIVO_MAX = 1;

function sumarDias(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + dias * MS_DIA).toISOString().slice(0, 10);
}

function diasInclusive(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / MS_DIA) + 1;
}

export default function JustificantesFamiliaPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId;

  const hoy = fechaEscolarDeHoy();
  const minDesde = sumarDias(hoy, -RETROACTIVO_MAX);

  const [hijos, setHijos] = React.useState<HijoPortalFamilia[] | null>(null);
  const [lista, setLista] = React.useState<Justificante[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState(false);

  const [alumnoId, setAlumnoId] = React.useState('');
  const [desde, setDesde] = React.useState(hoy);
  const [hasta, setHasta] = React.useState(hoy);
  const [motivo, setMotivo] = React.useState('');

  const diasCubiertos = diasInclusive(desde, hasta);
  const rangoValido = diasCubiertos >= 1 && diasCubiertos <= MAX_DIAS_TUTOR;
  const retroactivoOk = desde >= minDesde && hasta >= minDesde;

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeJustificarAusencia) return;
    setError(null);
    try {
      const [h, j] = await Promise.all([
        portalFamilia.hijos(tenantId),
        justificantesEscolares.listar(tenantId, {
          desde: sumarDias(hoy, -14),
          hasta: sumarDias(hoy, 30),
        }),
      ]);
      setHijos(h);
      setLista(j);
    } catch (e) {
      setError(e);
    }
  }, [tenantId, permisos.puedeJustificarAusencia, hoy]);

  React.useEffect(() => {
    if (hijos?.length === 1 && !alumnoId) setAlumnoId(hijos[0].id);
  }, [hijos, alumnoId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function registrar() {
    if (!tenantId || !alumnoId || !motivo.trim() || !rangoValido || !retroactivoOk) return;
    setOcupado(true);
    try {
      await justificantesEscolares.registrar(tenantId, {
        alumnoId,
        desde,
        hasta,
        motivo: motivo.trim(),
      });
      aviso.exito('Ausencia avisada. No te mandaremos avisos de inasistencia esos días.');
      setMotivo('');
      setDesde(hoy);
      setHasta(hoy);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(id: string) {
    if (!tenantId) return;
    setOcupado(true);
    try {
      await justificantesEscolares.quitar(tenantId, id);
      aviso.exito('Justificante quitado.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  if (!permisos.puedeJustificarAusencia) {
    return (
      <Pagina titulo="Avisar ausencia">
        <EstadoVacio
          titulo="Solo familias"
          descripcion="Entra con la cuenta del portal de papás para avisar que un hijo no vendrá."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Avisar ausencia"
      descripcion="Si tu hijo no vendrá hoy —o ya faltó ayer— avísalo aquí para que el colegio no te mande avisos de inasistencia."
      migas={
        <Link href="/familia" style={{ color: 'var(--ae-enlace)' }}>
          Mi familia
        </Link>
      }
    >
      <Alert severity="info" icon={<EventBusyOutlinedIcon />}>
        Desde el portal puedes cubrir hasta {MAX_DIAS_TUTOR} días, desde ayer en adelante. Para
        ausencias más largas o más antiguas, llama al colegio.
      </Alert>

      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}

      {hijos === null && !error ? <Cargando etiqueta="Cargando tus hijos" /> : null}

      {hijos && hijos.length === 0 ? (
        <EstadoVacio
          titulo="Sin hijos vinculados"
          descripcion="La escuela tiene que vincular a tus hijos con tu cuenta antes de que puedas avisar ausencias."
        />
      ) : null}

      {hijos && hijos.length > 0 ? (
        <Card sx={{ mt: 2 }}>
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6" component="h2">
                Registrar ausencia
              </Typography>
              <TextField
                select
                label="Hijo"
                size="small"
                value={alumnoId}
                onChange={(e) => setAlumnoId(e.target.value)}
                fullWidth
              >
                {hijos.map((h) => (
                  <MenuItem key={h.id} value={h.id}>
                    {h.persona.nombre}
                  </MenuItem>
                ))}
              </TextField>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  type="date"
                  size="small"
                  label="Desde"
                  value={desde}
                  onChange={(e) => setDesde(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: minDesde }}
                  fullWidth
                />
                <TextField
                  type="date"
                  size="small"
                  label="Hasta (inclusive)"
                  value={hasta}
                  onChange={(e) => setHasta(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: minDesde }}
                  fullWidth
                />
              </Stack>
              {!rangoValido ? (
                <Typography variant="caption" color="error">
                  El rango debe ser de 1 a {MAX_DIAS_TUTOR} días.
                </Typography>
              ) : null}
              {!retroactivoOk ? (
                <Typography variant="caption" color="error">
                  Solo puedes justificar desde ayer ({minDesde}) en adelante.
                </Typography>
              ) : null}
              <TextField
                label="Qué pasa"
                placeholder="Ej. amaneció con fiebre, cita médica…"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                multiline
                minRows={2}
                inputProps={{ maxLength: 300 }}
                helperText={`${motivo.length}/300`}
                fullWidth
                required
              />
              <Button
                variant="contained"
                disabled={ocupado || !alumnoId || !motivo.trim() || !rangoValido || !retroactivoOk}
                onClick={() => void registrar()}
                sx={{ alignSelf: 'flex-start' }}
              >
                Avisar ausencia
              </Button>
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {lista === null && hijos !== null && !error ? (
        <Box sx={{ mt: 3 }}>
          <Cargando />
        </Box>
      ) : null}

      {lista && lista.length > 0 ? (
        <Stack spacing={1.25} sx={{ mt: 3 }}>
          <Typography variant="h6" component="h2">
            Ausencias avisadas
          </Typography>
          {lista.map((j) => {
            const puedoQuitar = j.registradoPorId === yo?.id;
            const rango =
              j.desde === j.hasta
                ? j.desde
                : `${j.desde} → ${j.hasta} (${j.dias} ${j.dias === 1 ? 'día' : 'días'})`;
            return (
              <Card key={j.id} component="article">
                <CardContent>
                  <Stack spacing={1}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 700 }}>{j.alumno ?? 'Hijo'}</Typography>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          {rango}
                        </Typography>
                      </Box>
                      {puedoQuitar ? (
                        <Button
                          size="small"
                          color="error"
                          startIcon={<DeleteOutlineIcon />}
                          disabled={ocupado}
                          onClick={() => void quitar(j.id)}
                        >
                          Quitar
                        </Button>
                      ) : (
                        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          Registrado por el colegio
                        </Typography>
                      )}
                    </Stack>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {j.motivo}
                    </Typography>
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      ) : lista && lista.length === 0 && hijos !== null ? (
        <EstadoVacio
          titulo="Nada avisado recientemente"
          descripcion="Cuando avises que un hijo no vendrá, aparecerá aquí."
        />
      ) : null}
    </Pagina>
  );
}
