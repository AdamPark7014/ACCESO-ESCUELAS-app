'use client';

/**
 * Bancos de preguntas (exámenes, fase 1; boceto aprobado por Adam el 07-12-2026).
 *
 * Un banco es de quien lo hace. Compartido, los demás docentes del plantel lo
 * pueden sortear en sus exámenes, pero solo el autor lo cambia. Las preguntas
 * llevan tema y dificultad para sortear «4 fáciles, 4 medias y 2 difíciles».
 */
import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  Link as MuiLink,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';

import { Cargando, EstadoError, EstadoVacio, Pagina, useAviso, useConfirmar } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { bancosPreguntas, type BancoCompleto, type BancoResumen, type PreguntaDeBanco } from '../../../lib/api';
import { DIFICULTADES, EditorPregunta, respuestaLegible, tipoLegible } from '../_piezas/editor-pregunta';

export default function PaginaBancoPreguntas() {
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? null;
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [bancos, setBancos] = React.useState<BancoResumen[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [elegido, setElegido] = React.useState<string | null>(null);
  const [banco, setBanco] = React.useState<BancoCompleto | null>(null);
  const [nombreNuevo, setNombreNuevo] = React.useState('');
  const [creando, setCreando] = React.useState(false);
  const [agregando, setAgregando] = React.useState(false);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    try {
      setBancos(await bancosPreguntas.listar(tenantId));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);
  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const abrir = React.useCallback(
    async (id: string) => {
      if (!tenantId) return;
      setElegido(id);
      setBanco(null);
      setAgregando(false);
      try {
        setBanco(await bancosPreguntas.ver(tenantId, id));
      } catch (e) {
        aviso.desdeError(e);
      }
    },
    [tenantId, aviso],
  );

  async function crear() {
    if (!tenantId || !nombreNuevo.trim()) return;
    setCreando(true);
    try {
      const b = await bancosPreguntas.crear(tenantId, { nombre: nombreNuevo.trim() });
      setNombreNuevo('');
      await cargar();
      await abrir(b.id);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setCreando(false);
    }
  }

  async function compartir(valor: boolean) {
    if (!tenantId || !banco) return;
    try {
      await bancosPreguntas.cambiar(tenantId, banco.id, { compartido: valor });
      setBanco({ ...banco, compartido: valor });
      aviso.exito(valor ? 'Los demás docentes ya lo pueden sortear.' : 'Ahora solo tú lo ves.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  async function borrarBanco() {
    if (!tenantId || !banco) return;
    const r = await confirmar({
      titulo: `¿Borrar «${banco.nombre}»?`,
      descripcion: `Se borran sus ${banco.preguntas.length} preguntas. Los exámenes ya contestados no cambian.`,
      textoConfirmar: 'Borrar',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await bancosPreguntas.borrar(tenantId, banco.id);
      setElegido(null);
      setBanco(null);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  async function borrarPregunta(p: PreguntaDeBanco) {
    if (!tenantId || !banco) return;
    const r = await confirmar({
      titulo: '¿Quitar esta pregunta del banco?',
      descripcion: p.enunciado,
      textoConfirmar: 'Quitar',
      destructivo: true,
    });
    if (!r.confirmado) return;
    try {
      await bancosPreguntas.borrarPregunta(tenantId, banco.id, p.id);
      await abrir(banco.id);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  }

  const migas = [
    <MuiLink key="aula" component={Link} href="/aula" underline="hover" color="inherit">
      Aula
    </MuiLink>,
    <Typography key="banco" color="text.primary" fontSize="inherit">
      Banco de preguntas
    </Typography>,
  ];

  if (!tenantId) {
    return (
      <Pagina titulo="Banco de preguntas" migas={migas}>
        <Cargando etiqueta="Abriendo tus bancos…" />
      </Pagina>
    );
  }

  const porDificultad = (d: string) => (banco?.preguntas ?? []).filter((p) => p.dificultad === d).length;

  return (
    <Pagina
      titulo="Banco de preguntas"
      migas={migas}
      descripcion="Guarda preguntas una vez y sortéalas en tus exámenes: a cada alumno le toca un examen distinto."
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '300px 1fr' }, gap: 3, alignItems: 'start' }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              fullWidth
              label="Banco nuevo"
              placeholder="Química · Estequiometría"
              value={nombreNuevo}
              onChange={(e) => setNombreNuevo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void crear();
              }}
              inputProps={{ maxLength: 120 }}
            />
            <Button variant="contained" disabled={!nombreNuevo.trim() || creando} onClick={() => void crear()}>
              Crear
            </Button>
          </Stack>
          {bancos === null && error == null && <Cargando etiqueta="Buscando tus bancos…" alto={120} />}
          {bancos !== null && bancos.length === 0 && (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Todavía no hay bancos. Crea el primero con un nombre que diga la materia y el tema.
            </Typography>
          )}
          {bancos !== null && bancos.length > 0 && (
            <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {bancos.map((b, i) => (
                <li key={b.id}>
                  {i > 0 && <Divider component="div" />}
                  <Box
                    component="button"
                    type="button"
                    onClick={() => void abrir(b.id)}
                    aria-current={elegido === b.id ? 'true' : undefined}
                    sx={{
                      all: 'unset',
                      boxSizing: 'border-box',
                      display: 'block',
                      width: '100%',
                      cursor: 'pointer',
                      px: 2,
                      py: 1.25,
                      bgcolor: elegido === b.id ? 'action.selected' : undefined,
                      '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
                    }}
                  >
                    <Typography variant="body2" fontWeight={600}>
                      {b.nombre}
                    </Typography>
                    <Typography variant="caption" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {b.preguntas} {b.preguntas === 1 ? 'pregunta' : 'preguntas'}
                      {b.mio ? (b.compartido ? ' · compartido' : '') : ' · de otro docente'}
                    </Typography>
                  </Box>
                </li>
              ))}
            </Paper>
          )}
        </Stack>

        <Box>
          {!elegido && (
            <EstadoVacio
              titulo="Elige o crea un banco"
              descripcion="Luego, en el cuestionario de una tarea, usa «Sorteo del banco de preguntas» para que a cada alumno le toquen preguntas distintas."
            />
          )}
          {elegido && !banco && <Cargando etiqueta="Abriendo el banco…" alto={200} />}
          {banco && (
            <Stack spacing={2}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                <Typography variant="h3" component="h2" sx={{ flex: 1, fontSize: 'var(--ae-texto-lg)' }}>
                  {banco.nombre}
                </Typography>
                {banco.mio ? (
                  <>
                    <FormControlLabel
                      control={<Switch checked={banco.compartido} onChange={(e) => void compartir(e.target.checked)} />}
                      label="Compartir con los docentes del plantel"
                    />
                    <IconButton aria-label="Borrar el banco" onClick={() => void borrarBanco()}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </>
                ) : (
                  <Chip label="De otro docente · solo lectura" variant="outlined" />
                )}
              </Stack>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {DIFICULTADES.map((d) => (
                  <Chip
                    key={d.valor}
                    variant="outlined"
                    className="ae-cifras"
                    label={`${porDificultad(d.valor)} ${d.etiqueta.toLowerCase()}${porDificultad(d.valor) === 1 ? '' : 's'}`}
                  />
                ))}
              </Stack>
              {banco.preguntas.length === 0 ? (
                <Alert severity="info">Este banco está vacío. Agrega preguntas con su dificultad para poder sortearlas.</Alert>
              ) : (
                <Paper variant="outlined" component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                  {banco.preguntas.map((p, n) => (
                    <li key={p.id}>
                      {n > 0 && <Divider component="div" />}
                      <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ pl: 2, pr: 1, py: 1.25 }}>
                        <Typography variant="body2" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)', pt: 0.25 }}>
                          {n + 1}.
                        </Typography>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="body2" fontWeight={600} sx={{ wordBreak: 'break-word' }}>
                            {p.enunciado}
                          </Typography>
                          <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
                            {tipoLegible(p.tipo)} · {p.puntos} {p.puntos === 1 ? 'punto' : 'puntos'} ·{' '}
                            {DIFICULTADES.find((d) => d.valor === p.dificultad)?.etiqueta}
                            {p.tema ? ` · ${p.tema}` : ''}
                          </Typography>
                          <Typography variant="caption" component="p" sx={{ color: 'var(--ae-exito)', wordBreak: 'break-word' }}>
                            Correcta: {respuestaLegible(p)}
                          </Typography>
                        </Box>
                        {banco.mio && (
                          <IconButton aria-label={`Quitar la pregunta ${n + 1}`} onClick={() => void borrarPregunta(p)}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        )}
                      </Stack>
                    </li>
                  ))}
                </Paper>
              )}
              {banco.mio &&
                (agregando ? (
                  <EditorPregunta
                    conBanco
                    alCancelar={() => setAgregando(false)}
                    alEnviar={async (p) => {
                      await bancosPreguntas.agregarPregunta(tenantId, banco.id, {
                        ...p,
                        dificultad: p.dificultad ?? 'MEDIA',
                      });
                      aviso.exito('Pregunta guardada en el banco.');
                      setAgregando(false);
                      await abrir(banco.id);
                      await cargar();
                    }}
                  />
                ) : (
                  <Box>
                    <Button startIcon={<AddIcon />} variant="outlined" onClick={() => setAgregando(true)}>
                      Agregar pregunta
                    </Button>
                  </Box>
                ))}
            </Stack>
          )}
        </Box>
      </Box>
    </Pagina>
  );
}
