'use client';

import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import SendIcon from '@mui/icons-material/Send';
import RefreshIcon from '@mui/icons-material/Refresh';
import LockOpenOutlinedIcon from '@mui/icons-material/LockOpenOutlined';
import SaveIcon from '@mui/icons-material/Save';
import {
  caseta,
  inasistenciaEscolar,
  type Puerta,
  type ResumenInasistencia,
} from '../../lib/api';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  useAviso,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { fechaEscolarDeHoy } from '../../lib/reloj';

/**
 * Dirección ve el plantel; DOCENTE solo su aula (el API recorta).
 * Encolar es solo ADMIN/DIRECTOR — el botón no se enseña al resto.
 */
export default function InasistenciaPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId;
  const puedeEncolar = permisos.puedeVerColaAvisos; // ADMIN/DIRECTOR

  const [fecha, setFecha] = React.useState(fechaEscolarDeHoy);
  const [resumen, setResumen] = React.useState<ResumenInasistencia | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const [puertasIgnoradas, setPuertasIgnoradas] = React.useState<string[]>([]);
  const [inventario, setInventario] = React.useState<Puerta[]>([]);
  const [puertaNueva, setPuertaNueva] = React.useState<Puerta | null>(null);
  const [candadosSucios, setCandadosSucios] = React.useState(false);

  const cargarCandados = React.useCallback(async () => {
    if (!tenantId || !puedeEncolar) return;
    try {
      const [candados, sitios] = await Promise.all([
        inasistenciaEscolar.candados(tenantId),
        caseta.sitios(),
      ]);
      setPuertasIgnoradas(candados.puertasIgnoradas);
      setInventario(sitios.flatMap((s) => s.puertas));
      setCandadosSucios(false);
    } catch (e) {
      aviso.desdeError(e);
    }
  }, [tenantId, puedeEncolar, aviso]);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeVerInasistencia) return;
    setError(null);
    try {
      setResumen(await inasistenciaEscolar.resumen(tenantId, fecha));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, fecha, permisos.puedeVerInasistencia]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  React.useEffect(() => {
    void cargarCandados();
  }, [cargarCandados]);

  const nombrePuerta = React.useCallback(
    (id: string) => inventario.find((p) => p.id === id)?.nombre ?? id,
    [inventario],
  );

  const puertasDisponibles = inventario.filter((p) => !puertasIgnoradas.includes(p.id));

  function agregarPuertaIgnorada() {
    if (!puertaNueva) return;
    setPuertasIgnoradas((prev) => [...prev, puertaNueva.id]);
    setPuertaNueva(null);
    setCandadosSucios(true);
  }

  function quitarPuertaIgnorada(id: string) {
    setPuertasIgnoradas((prev) => prev.filter((x) => x !== id));
    setCandadosSucios(true);
  }

  async function guardarCandados() {
    if (!tenantId || !puedeEncolar) return;
    setOcupado(true);
    try {
      const out = await inasistenciaEscolar.guardarCandados(tenantId, puertasIgnoradas);
      setPuertasIgnoradas(out.puertasIgnoradas);
      setCandadosSucios(false);
      aviso.exito('Candados guardados. El cron y las detecciones las leen solas.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function encolar() {
    if (!tenantId || !puedeEncolar) return;
    setOcupado(true);
    try {
      const out = await inasistenciaEscolar.ejecutar(tenantId, { fecha });
      aviso.exito(
        `Encolados ${out.encolados}` +
          (out.duplicadosEvitados > 0 ? ` (${out.duplicadosEvitados} ya estaban)` : ''),
      );
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  if (!permisos.puedeVerInasistencia || permisos.esTutor) {
    return (
      <Pagina titulo="Inasistencia">
        <EstadoVacio
          titulo="Sin acceso"
          descripcion="Esta pantalla es del plantel, no del portal de familia."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Inasistencia"
      descripcion="Quién no llegó, a quién se avisó y por qué se retuvo el resto. Previsualiza antes de encolar."
      acciones={
        <Stack direction="row" spacing={1} flexWrap="wrap">
          <TextField
            type="date"
            size="small"
            label="Día"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            InputLabelProps={{ shrink: true }}
            inputProps={{ 'aria-label': 'Fecha escolar' }}
          />
          <Button
            startIcon={<RefreshIcon />}
            onClick={() => void cargar()}
            disabled={ocupado}
          >
            Actualizar
          </Button>
          {puedeEncolar ? (
            <Button
              variant="contained"
              color="warning"
              startIcon={<SendIcon />}
              disabled={ocupado || !resumen || resumen.avisadas === 0}
              onClick={() => void encolar()}
            >
              Encolar avisos
            </Button>
          ) : null}
        </Stack>
      }
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {!resumen && !error ? <Cargando /> : null}

      <Alert severity="info">
        El cron está apagado por omisión; no lo enciendas sin candados +{' '}
        <code>INASISTENCIA_TENANTS</code> (y <code>INASISTENCIA_AUTOMATICA</code> en el
        servidor). Desde el navegador no se puede saber si está encendido; aquí solo
        previsualizas y encolas a mano.
      </Alert>

      {resumen ? (
        <Stack spacing={2}>
          <Alert severity="info" icon={<PersonOffOutlinedIcon />}>
            {resumen.fecha}: {resumen.ausencias} ausencias · {resumen.avisadas} avisables ·{' '}
            {resumen.retenidas} retenidas
            {resumen.alumnos
              ? ` · ${resumen.alumnos.conMarcaje}/${resumen.alumnos.evaluables} con entrada`
              : ''}
          </Alert>

          {puedeEncolar ? (
            <Alert severity="warning">
              «Encolar avisos» escribe notificaciones PENDIENTE. No reenvía las ya entregadas.
            </Alert>
          ) : null}

          {puedeEncolar ? (
            <Card component="section">
              <CardContent>
                <Stack spacing={2}>
                  <Typography variant="h6" component="h2">
                    <LockOpenOutlinedIcon sx={{ mr: 1, verticalAlign: 'text-bottom' }} />
                    Candados de puertas
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
                    Lectores fuera de servicio a sabiendas. Se persisten por plantel: el cron y
                    las detecciones las fusionan con cualquier lista extra de una corrida puntual.
                  </Typography>
                  {puertasIgnoradas.length === 0 ? (
                    <Typography variant="body2">Ninguna puerta ignorada.</Typography>
                  ) : (
                    <Stack direction="row" flexWrap="wrap" gap={1}>
                      {puertasIgnoradas.map((id) => (
                        <Chip
                          key={id}
                          label={nombrePuerta(id)}
                          onDelete={() => quitarPuertaIgnorada(id)}
                          size="small"
                        />
                      ))}
                    </Stack>
                  )}
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="flex-start">
                    <Autocomplete
                      sx={{ flex: 1, minWidth: 240 }}
                      options={puertasDisponibles}
                      getOptionLabel={(p) => `${p.nombre} (${p.id.slice(0, 8)}…)`}
                      value={puertaNueva}
                      onChange={(_, v) => setPuertaNueva(v)}
                      renderInput={(params) => (
                        <TextField {...params} label="Agregar puerta" size="small" />
                      )}
                    />
                    <Button onClick={agregarPuertaIgnorada} disabled={!puertaNueva || ocupado}>
                      Agregar
                    </Button>
                    <Button
                      variant="contained"
                      startIcon={<SaveIcon />}
                      onClick={() => void guardarCandados()}
                      disabled={ocupado || !candadosSucios}
                    >
                      Guardar candados
                    </Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ) : null}

          <Typography variant="h6" component="h2">
            Por qué no se avisó
          </Typography>
          {resumen.noAvisadas.length === 0 ? (
            <EstadoVacio
              titulo="Nada retenido"
              descripcion="Todas las ausencias avisables pasan los candados, o no hubo ausencias."
            />
          ) : (
            <Stack spacing={1.25}>
              {resumen.noAvisadas.map((b) => (
                <Card key={b.motivo} component="article">
                  <CardContent>
                    <Typography sx={{ fontWeight: 700 }}>
                      {b.motivo} · {b.cuantos}
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)', mt: 0.5 }}>
                      {b.detalle}
                    </Typography>
                    {b.alumnos.length > 0 ? (
                      <Typography variant="body2" sx={{ mt: 1 }}>
                        {b.alumnos.join(', ')}
                        {b.cuantos > b.alumnos.length ? '…' : ''}
                      </Typography>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </Stack>
          )}
        </Stack>
      ) : null}
    </Pagina>
  );
}
