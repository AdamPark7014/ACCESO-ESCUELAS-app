'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import Link from 'next/link';
import { motivoDeJustificante, type CategoriaJustificante, type HijoPortalFamilia } from '@escuela/dominio';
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
import { diaYMes, fechaEscolarDeHoy } from '../../../lib/reloj';
import { REVISION_LEGIBLE } from '../../justificantes/_piezas/justificantes';
import { SelectorDeMotivo } from '../../justificantes/_piezas/selector-motivo';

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
  const [categoria, setCategoria] = React.useState<CategoriaJustificante | null>(null);
  const [nota, setNota] = React.useState('');
  const [intentoAvisar, setIntentoAvisar] = React.useState(false);
  /** Comprobante opcional (nota del médico, receta). */
  const [archivo, setArchivo] = React.useState<File | null>(null);

  const diasCubiertos = diasInclusive(desde, hasta);
  const rangoValido = diasCubiertos >= 1 && diasCubiertos <= MAX_DIAS_TUTOR;
  const retroactivoOk = desde >= minDesde && hasta >= minDesde;
  const motivoOk = categoria !== null && motivoDeJustificante({ categoria, nota }).ok;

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

  // Un solo hijo: ya viene elegido. Con varios, `?hijo=` (que ponen «Avisar que no va» y «Justificar» de la
  // portada) elige al que tocaron, para no pedirle a la familia que lo vuelva a buscar en la lista.
  React.useEffect(() => {
    if (!hijos || alumnoId) return;
    const pedido = new URLSearchParams(window.location.search).get('hijo');
    if (pedido && hijos.some((h) => h.id === pedido)) setAlumnoId(pedido);
    else if (hijos.length === 1) setAlumnoId(hijos[0].id);
  }, [hijos, alumnoId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function registrar() {
    setIntentoAvisar(true);
    if (!tenantId || !alumnoId || !motivoOk || !rangoValido || !retroactivoOk) return;
    setOcupado(true);
    try {
      const creado = await justificantesEscolares.registrar(tenantId, {
        alumnoId,
        desde,
        hasta,
        categoria: categoria!,
        ...(nota.trim() ? { notaReservada: nota.trim() } : {}),
      });
      if (archivo) {
        // El comprobante es opcional: si la subida falla, el aviso ya quedó y se dice.
        try {
          await justificantesEscolares.subirComprobante(tenantId, creado.id, archivo);
        } catch (e) {
          aviso.desdeError(e);
        }
      }
      aviso.exito('Listo, avisaste que no va. El colegio lo revisa.');
      setCategoria(null);
      setNota('');
      setIntentoAvisar(false);
      setArchivo(null);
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
      <Pagina titulo="Avisar que no va">
        <EstadoVacio
          titulo="Solo para familias"
          descripcion="Entra con la cuenta de papás para avisar que un hijo no va."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Avisar que no va"
      descripcion="El colegio lo revisa y, si lo aprueba, vale como justificante."
      migas={
        <Link href="/familia" style={{ color: 'var(--ae-enlace)' }}>
          Mi familia
        </Link>
      }
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}

      {hijos === null && !error ? <Cargando etiqueta="Cargando tus hijos" /> : null}

      {hijos && hijos.length === 0 ? (
        <EstadoVacio
          titulo="Sin hijos vinculados"
          descripcion="El colegio los vincula con tu cuenta. Si ya te dieron de alta, avísales."
        />
      ) : null}

      {hijos && hijos.length > 0 ? (
        <Card>
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6" component="h2">
                ¿Quién no va?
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
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 2, sm: 1 }}>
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
                  Pueden ser de 1 a {MAX_DIAS_TUTOR} días seguidos. Para más, llama al colegio.
                </Typography>
              ) : null}
              {!retroactivoOk ? (
                <Typography variant="caption" color="error">
                  Solo desde ayer ({diaYMes(minDesde)}) en adelante. Antes de eso, llama al colegio.
                </Typography>
              ) : null}
              <SelectorDeMotivo
                idBase="justificante-familia"
                desdeLaFamilia
                categoria={categoria}
                nota={nota}
                onCategoria={setCategoria}
                onNota={setNota}
                intentoGuardar={intentoAvisar}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                <Button
                  component="label"
                  // Un <label> no puede llevar role="button" (axe aria-allowed-role): el control es el <input>, que
                  // queda visible para el teclado y el lector de pantalla, solo que sin pintarse.
                  role={undefined}
                  tabIndex={-1}
                  variant="outlined"
                  size="small"
                  startIcon={<AttachFileIcon />}
                  sx={{
                    minHeight: 44,
                    '&:has(input:focus-visible)': {
                      outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
                      outlineOffset: 'var(--ae-foco-separacion)',
                    },
                  }}
                >
                  {archivo ? 'Cambiar el comprobante' : 'Adjuntar comprobante (opcional)'}
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', opacity: 0 }}
                    onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
                  />
                </Button>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                  {archivo ? archivo.name : 'Nota del médico o receta, en PDF o foto. Solo el colegio la ve.'}
                </Typography>
              </Stack>
              <Button
                variant="contained"
                disabled={ocupado || !alumnoId || !rangoValido || !retroactivoOk}
                onClick={() => void registrar()}
                sx={{ alignSelf: { sm: 'flex-start' } }}
              >
                Avisar que no va
              </Button>
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {lista === null && hijos !== null && !error ? (
        <Box>
          <Cargando />
        </Box>
      ) : null}

      {lista && lista.length > 0 ? (
        <Stack spacing={1.25}>
          <Typography variant="h6" component="h2">
            Lo que ya avisaste
          </Typography>
          {lista.map((j) => {
            // Ya aprobado vale en el expediente: lo quita el colegio, no la familia desde el teléfono.
            const puedoQuitar = j.registradoPorId === yo?.id && j.estado !== 'APROBADO';
            const revision = REVISION_LEGIBLE[j.estado];
            const rango =
              j.desde === j.hasta
                ? diaYMes(j.desde)
                : `${diaYMes(j.desde)} al ${diaYMes(j.hasta)} (${j.dias} ${j.dias === 1 ? 'día' : 'días'})`;
            return (
              <Card key={j.id} component="article">
                <CardContent>
                  <Stack spacing={1}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" alignItems="center" flexWrap="wrap" useFlexGap gap={0.75}>
                          <Typography sx={{ fontWeight: 700 }}>{j.alumno ?? 'Hijo'}</Typography>
                          <Chip size="small" label={revision.texto} color={revision.color} variant={j.estado === 'APROBADO' ? 'filled' : 'outlined'} />
                        </Stack>
                        <Typography variant="body2" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)' }}>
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
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Lo registró el colegio
                        </Typography>
                      )}
                    </Stack>
                    {j.motivo ? (
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                        {j.motivo}
                      </Typography>
                    ) : null}
                    {j.notaReservada ? (
                      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                        Tu nota: {j.notaReservada}
                      </Typography>
                    ) : null}
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                      {j.estado === 'RECHAZADO'
                        ? `El colegio no lo aceptó${j.motivoRechazo ? `: ${j.motivoRechazo}` : '.'} La falta cuenta; si es un error, llama al colegio.`
                        : revision.ayuda}
                    </Typography>
                    {j.comprobante ? (
                      <Box>
                        <Button
                          size="small"
                          startIcon={<AttachFileIcon fontSize="small" />}
                          onClick={() => tenantId && void justificantesEscolares.descargarComprobante(tenantId, j).catch((e) => aviso.desdeError(e))}
                          sx={{ minHeight: 44 }}
                        >
                          Tu comprobante
                        </Button>
                      </Box>
                    ) : null}
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      ) : lista && lista.length === 0 && hijos !== null ? (
        <EstadoVacio
          titulo="Aún no has avisado nada"
          descripcion="Lo que avises que no va aparecerá aquí."
        />
      ) : null}
    </Pagina>
  );
}
