'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import SendIcon from '@mui/icons-material/Send';
import RefreshIcon from '@mui/icons-material/Refresh';
import {
  inasistenciaEscolar,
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

  const cargar = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeVerAsistencia) return;
    setError(null);
    try {
      setResumen(await inasistenciaEscolar.resumen(tenantId, fecha));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, fecha, permisos.puedeVerAsistencia]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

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

  if (!permisos.puedeVerAsistencia || permisos.esTutor) {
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
              «Encolar avisos» escribe notificaciones PENDIENTE. No reenvía las ya
              entregadas. El cron automático sigue apagado salvo
              INASISTENCIA_AUTOMATICA + allowlist de tenant.
            </Alert>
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
