'use client';

import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import RefreshIcon from '@mui/icons-material/Refresh';
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined';
import type { AlumnoListado } from '@escuela/dominio';
import {
  asistenciaEscolar,
  justificantesEscolares,
  type Justificante,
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

const MS_DIA = 86_400_000;

function sumarDias(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + dias * MS_DIA).toISOString().slice(0, 10);
}

function diasInclusive(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / MS_DIA) + 1;
}

function TarjetaJustificante({
  j,
  ocupado,
  onQuitar,
}: {
  j: Justificante;
  ocupado: boolean;
  onQuitar: () => void;
}) {
  return (
    <Card component="article">
      <CardContent>
        <Stack spacing={1}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
            <BoxTitulo j={j} />
            <Button
              size="small"
              color="error"
              startIcon={<DeleteOutlineIcon />}
              disabled={ocupado}
              onClick={onQuitar}
            >
              Quitar
            </Button>
          </Stack>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {j.motivo}
          </Typography>
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
            {j.tutor ? `Avisó ${j.tutor} · ` : ''}
            Registrado {new Date(j.creadoEn).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

function BoxTitulo({ j }: { j: Justificante }) {
  const rango =
    j.desde === j.hasta
      ? j.desde
      : `${j.desde} → ${j.hasta} (${j.dias} ${j.dias === 1 ? 'día' : 'días'})`;
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontWeight: 700 }}>{j.alumno ?? 'Alumno'}</Typography>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
        {rango}
      </Typography>
    </Box>
  );
}

export default function JustificantesPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId;

  const hoy = fechaEscolarDeHoy();
  const [desde, setDesde] = React.useState(() => sumarDias(hoy, -30));
  const [hasta, setHasta] = React.useState(() => sumarDias(hoy, 30));
  const [lista, setLista] = React.useState<Justificante[] | null>(null);
  const [alumnos, setAlumnos] = React.useState<AlumnoListado[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const [mostrarAlta, setMostrarAlta] = React.useState(false);

  const [alumno, setAlumno] = React.useState<AlumnoListado | null>(null);
  const [nuevoDesde, setNuevoDesde] = React.useState(hoy);
  const [nuevoHasta, setNuevoHasta] = React.useState(hoy);
  const [motivo, setMotivo] = React.useState('');

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeVerJustificantes) return;
    setError(null);
    try {
      setLista(await justificantesEscolares.listar(tenantId, { desde, hasta }));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, desde, hasta, permisos.puedeVerJustificantes]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  React.useEffect(() => {
    if (!tenantId || !permisos.puedeVerJustificantes) return;
    void asistenciaEscolar.alumnos(tenantId).then(setAlumnos).catch(() => setAlumnos([]));
  }, [tenantId, permisos.puedeVerJustificantes]);

  async function registrar() {
    if (!tenantId || !alumno || !motivo.trim()) return;
    setOcupado(true);
    try {
      await justificantesEscolares.registrar(tenantId, {
        alumnoId: alumno.id,
        desde: nuevoDesde,
        hasta: nuevoHasta,
        motivo: motivo.trim(),
      });
      aviso.exito('Justificante registrado. Los avisos pendientes de esos días se descartan.');
      setMostrarAlta(false);
      setAlumno(null);
      setMotivo('');
      setNuevoDesde(hoy);
      setNuevoHasta(hoy);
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
      aviso.exito('Justificante quitado. Esos días vuelven a ser avisables.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  if (!permisos.puedeVerJustificantes) {
    return (
      <Pagina titulo="Justificantes">
        <EstadoVacio
          titulo="Sin acceso"
          descripcion="Solo ventanilla y dirección registran ausencias avisadas."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Justificantes"
      descripcion="Ausencias que la familia o el colegio ya avisaron. Apagan avisos de inasistencia en el rango cubierto."
      acciones={
        <Stack direction="row" spacing={1} flexWrap="wrap">
          <TextField
            type="date"
            size="small"
            label="Desde"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            type="date"
            size="small"
            label="Hasta"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
          <Button startIcon={<RefreshIcon />} onClick={() => void cargar()} disabled={ocupado}>
            Actualizar
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setMostrarAlta((v) => !v)}
          >
            Registrar
          </Button>
        </Stack>
      }
    >
      <Alert severity="info" icon={<EventBusyOutlinedIcon />}>
        El filtro es por días cubiertos, no por fecha de registro. Quitar un justificante
        hace que el alumno vuelva a ser avisable esos días.
      </Alert>

      {mostrarAlta ? (
        <Card sx={{ mt: 2 }}>
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6" component="h2">
                Nuevo justificante
              </Typography>
              <Autocomplete
                options={alumnos.filter((a) => a.activo !== false)}
                getOptionLabel={(a) => a.persona?.nombre ?? a.id}
                value={alumno}
                onChange={(_, v) => setAlumno(v)}
                renderInput={(params) => (
                  <TextField {...params} label="Alumno" size="small" required />
                )}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  type="date"
                  size="small"
                  label="Desde"
                  value={nuevoDesde}
                  onChange={(e) => setNuevoDesde(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                />
                <TextField
                  type="date"
                  size="small"
                  label="Hasta (inclusive)"
                  value={nuevoHasta}
                  onChange={(e) => setNuevoHasta(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                />
              </Stack>
              <TextField
                label="Motivo"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                multiline
                minRows={2}
                inputProps={{ maxLength: 300 }}
                helperText={`${motivo.length}/300 · ${diasInclusive(nuevoDesde, nuevoHasta)} día(s) cubiertos`}
                required
                fullWidth
              />
              <Stack direction="row" spacing={1}>
                <Button variant="contained" disabled={ocupado || !alumno || !motivo.trim()} onClick={() => void registrar()}>
                  Guardar
                </Button>
                <Button onClick={() => setMostrarAlta(false)} disabled={ocupado}>
                  Cancelar
                </Button>
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      ) : null}

      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {lista === null && !error ? <Cargando /> : null}

      {lista && lista.length === 0 && !error ? (
        <EstadoVacio
          titulo="Nada en este rango"
          descripcion="No hay justificantes que cubran esas fechas. Amplía el rango o registra uno nuevo."
        />
      ) : null}

      {lista && lista.length > 0 ? (
        <Stack spacing={1.25} sx={{ mt: 2 }}>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-tenue)' }}>
            {lista.length} justificante{lista.length === 1 ? '' : 's'}
          </Typography>
          {lista.map((j) => (
            <TarjetaJustificante
              key={j.id}
              j={j}
              ocupado={ocupado}
              onQuitar={() => void quitar(j.id)}
            />
          ))}
        </Stack>
      ) : null}
    </Pagina>
  );
}
