'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import QrCode2Icon from '@mui/icons-material/QrCode2';

import { EstadoError, useAviso, useConfirmar } from '../../../components/ui';
import { enrolamientoFacial, type NivelDeAccesoConAsignados } from '../../../lib/api';
import type { FilaAlumno } from './padron';

/**
 * Las dos credenciales que no son el rostro: el QR y las puertas.
 *
 * Van en ventanas propias en vez de en botones sueltos dentro de la fila
 * porque son cosas distintas de enrolar y no se hacen a la vez. Cada una tiene
 * su propio estado de «trabajando», así que pedir un QR ya no deja congelada
 * la pantalla entera.
 */

/**
 * El QR del alumno. Se emite una vez, viaja una vez y no se guarda.
 *
 * No hay forma de volver a verlo recargando: si se cierra, se pide otro. Es
 * deliberado —guardar el QR sería guardar una credencial de acceso al
 * colegio— y por eso la ventana lo dice antes de que alguien lo intente.
 */
export function VentanaQr({
  alumno,
  tenantId,
  onCerrar,
}: {
  alumno: FilaAlumno | null;
  tenantId: string;
  onCerrar: () => void;
}) {
  const [codigo, setCodigo] = React.useState<string | null>(null);
  const [pidiendo, setPidiendo] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const pedir = React.useCallback(
    async (alumnoId: string) => {
      setPidiendo(true);
      setError(null);
      try {
        const out = await enrolamientoFacial.credencialQr(tenantId, alumnoId);
        if (!out.code) throw new Error('Hik-Connect no devolvió ningún código.');
        setCodigo(out.code);
      } catch (e) {
        setError(e);
      } finally {
        setPidiendo(false);
      }
    },
    [tenantId],
  );

  React.useEffect(() => {
    if (!alumno) {
      setCodigo(null);
      setError(null);
      return;
    }
    void pedir(alumno.id);
  }, [alumno, pedir]);

  return (
    <Dialog open={alumno !== null} onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>Credencial QR</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} alignItems="center">
          <Typography variant="body2" sx={{ alignSelf: 'flex-start' }}>
            {alumno?.nombre}
          </Typography>

          {pidiendo && (
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ py: 3 }}>
              <CircularProgress size={18} />
              <Typography variant="body2">Pidiendo el código…</Typography>
            </Stack>
          )}

          {error != null && (
            <EstadoError
              error={error}
              onReintentar={alumno ? () => void pedir(alumno.id) : undefined}
            />
          )}

          {codigo && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                alt={`Código QR de ${alumno?.nombre ?? 'el alumno'}`}
                src={codigo.startsWith('data:') ? codigo : `data:image/png;base64,${codigo}`}
                style={{
                  maxWidth: 220,
                  width: '100%',
                  padding: 12,
                  // Blanco literal, y es la excepción deliberada a «cero hexes»
                  // que comparte con la credencial de `/visitas`: un lector de
                  // QR necesita blanco puro detrás del código. Con un token de
                  // superficie, el día que un colegio traiga su marca el fondo
                  // deja de ser blanco y el código deja de leerse — y entonces
                  // el visitante se queda en la puerta. El radio sí es token.
                  background: '#ffffff',
                  borderRadius: 'var(--ae-radio-md)',
                }}
              />
              <Alert severity="info" sx={{ width: '100%' }}>
                <AlertTitle>Este código no se guarda</AlertTitle>
                Viaja una vez y desaparece al cerrar. Si el colegio lo tiene configurado como
                dinámico, además caduca en torno a un minuto: enséñalo ahora o pide otro.
              </Alert>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onCerrar}>Cerrar</Button>
        {codigo && alumno && (
          <Button
            variant="outlined"
            startIcon={<QrCode2Icon />}
            disabled={pidiendo}
            onClick={() => void pedir(alumno.id)}
          >
            Pedir otro
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

/**
 * Qué puertas puede abrir un alumno.
 *
 * Quitarle el nivel a alguien es dejarle fuera del colegio mañana por la
 * mañana, así que se confirma diciendo exactamente eso. Asignar no se
 * confirma: es la operación reversible de las dos.
 */
export function VentanaPuertas({
  alumno,
  tenantId,
  niveles,
  puedeConfigurar,
  onCerrar,
  onCambio,
}: {
  alumno: FilaAlumno | null;
  tenantId: string;
  niveles: NivelDeAccesoConAsignados[];
  puedeConfigurar: boolean;
  onCerrar: () => void;
  onCambio: () => void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [elegido, setElegido] = React.useState('');
  const [trabajando, setTrabajando] = React.useState<'asignar' | 'quitar' | null>(null);

  /** Los niveles que este alumno ya tiene, sacados de las asignaciones que ya vinieron. */
  const suyos = React.useMemo(() => {
    if (!alumno) return [];
    return niveles.filter((n) => n.asignaciones.some((a) => a.alumnoId === alumno.id));
  }, [niveles, alumno]);

  React.useEffect(() => {
    if (!alumno) return;
    setElegido(suyos[0]?.hctAccessLevelId ?? niveles[0]?.hctAccessLevelId ?? '');
    setTrabajando(null);
  }, [alumno, suyos, niveles]);

  async function asignar() {
    if (!alumno || !elegido) return;
    setTrabajando('asignar');
    try {
      await enrolamientoFacial.asignarNivel(tenantId, alumno.id, elegido);
      aviso.exito(`${alumno.nombre} ya puede abrir esas puertas.`);
      onCambio();
      onCerrar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setTrabajando(null);
    }
  }

  async function quitar() {
    if (!alumno || !elegido) return;
    const nombreNivel = niveles.find((n) => n.hctAccessLevelId === elegido)?.nombre ?? 'ese nivel';
    const r = await confirmar({
      titulo: `¿Quitarle «${nombreNivel}» a ${alumno.nombre}?`,
      descripcion:
        'Deja de poder abrir esas puertas de inmediato, tenga el rostro enrolado o no. Si mañana llega al colegio, el torniquete no le abrirá.',
      destructivo: true,
      textoConfirmar: 'Quitar el acceso',
    });
    if (!r.confirmado) return;

    setTrabajando('quitar');
    try {
      await enrolamientoFacial.quitarNivel(tenantId, alumno.id, elegido);
      aviso.exito(`${alumno.nombre} ya no puede abrir esas puertas.`);
      onCambio();
      onCerrar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setTrabajando(null);
    }
  }

  return (
    <Dialog open={alumno !== null} onClose={onCerrar} maxWidth="xs" fullWidth>
      <DialogTitle>Qué puertas puede abrir</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2">{alumno?.nombre}</Typography>

          {niveles.length === 0 ? (
            <Alert severity="info">
              Todavía no hay ningún nivel de acceso copiado desde Hik-Connect. Espeja los
              niveles desde la cabecera de la pantalla y vuelve.
            </Alert>
          ) : (
            <>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {suyos.length === 0
                  ? 'Ahora mismo no tiene ninguno asignado.'
                  : `Ahora mismo tiene: ${suyos.map((n) => n.nombre).join(', ')}.`}
              </Typography>

              <TextField
                select
                size="small"
                label="Nivel de acceso"
                fullWidth
                value={elegido}
                onChange={(e) => setElegido(e.target.value)}
                disabled={!puedeConfigurar}
              >
                {niveles.map((n) => (
                  <MenuItem key={n.id} value={n.hctAccessLevelId}>
                    {n.nombre}
                  </MenuItem>
                ))}
              </TextField>

              {!puedeConfigurar && (
                <Alert severity="info">
                  Puedes ver qué puertas tiene asignadas, pero cambiarlo es cosa de dirección.
                </Alert>
              )}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onCerrar}>Cerrar</Button>
        <Box sx={{ flex: 1 }} />
        <Button
          color="warning"
          disabled={!puedeConfigurar || !elegido || trabajando !== null}
          onClick={() => void quitar()}
        >
          {trabajando === 'quitar' ? 'Quitando…' : 'Quitar'}
        </Button>
        <Button
          variant="contained"
          disabled={!puedeConfigurar || !elegido || trabajando !== null}
          onClick={() => void asignar()}
        >
          {trabajando === 'asignar' ? 'Asignando…' : 'Asignar'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
