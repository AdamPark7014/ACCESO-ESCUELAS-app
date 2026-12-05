'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import BadgeIcon from '@mui/icons-material/BadgeOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import FaceIcon from '@mui/icons-material/FaceRetouchingNaturalOutlined';
import FolderIcon from '@mui/icons-material/FolderSharedOutlined';
import LinkOffIcon from '@mui/icons-material/LinkOffOutlined';
import MailIcon from '@mui/icons-material/MailOutline';
import PersonOffIcon from '@mui/icons-material/PersonOffOutlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import UndoIcon from '@mui/icons-material/UndoOutlined';
import { IconButton, Tooltip } from '@mui/material';

import { Correo, EstadoError, Iniciales } from '../../../components/ui';
import { gobiernoPadron, motivoDelBloqueoEnCristiano } from '../../../lib/api';
import type { VeredictoFacial } from '../../../lib/api';
import type { FilaAlumno, TutorDeLaFila } from './padron';

/** Lo que se puede hacer desde la ficha. La pantalla decide qué es cada cosa. */
export interface AccionesDeLaFichaDeAlumno {
  corregir: (a: FilaAlumno) => void;
  darDeBaja: (a: FilaAlumno) => void;
  reinscribir: (a: FilaAlumno) => void;
  desvincular: (a: FilaAlumno, t: TutorDeLaFila) => void;
}

/* ══════════════════════════════════════════════════════════════════════════
   LA FICHA DE UN ALUMNO

   Aquí es donde se pide el veredicto de verdad —`consentimiento-facial`, uno
   por alumno— y NO en la lista. La pantalla anterior lo pedía para los 202 al
   cargar; el techo del servidor son 120 peticiones por minuto, así que la
   segunda visita se autolimitaba y las etiquetas salían todas en gris.

   La diferencia entre las dos cosas importa y la ficha la dice en voz alta:

   - La lista pinta `Persona.consintioBiometricos`, que es el espejo que el
     servidor mantiene al otorgar y revocar. Es rápido y suele acertar.
   - El veredicto sabe además de avisos de privacidad caducados, de firmas por
     un medio que no vale para biométricos y de tutores sin facultad. Es lo
     que de verdad decide si el enrolamiento va a pasar o a rebotar con 403.

   Sin fotografía, por diseño: esta plataforma no guarda la cara de ningún
   menor (ADR-0005). El círculo de iniciales es todo lo que hay, y basta.
   ══════════════════════════════════════════════════════════════════════════ */

export function FichaDeAlumno({
  fila,
  tenantId,
  puedeGestionar,
  puedeGestionarVinculos,
  verRostro,
  acciones,
  onCerrar,
}: {
  fila: FilaAlumno | null;
  tenantId: string | null;
  /** PATCH y DELETE de `/alumnos` → solo ADMIN y DIRECTOR. */
  puedeGestionar: boolean;
  /** La relación tutor–alumno sí la toca OPERADOR: es otro `@Roles`. */
  puedeGestionarVinculos: boolean;
  /**
   * Si quien mira puede ver el estado del rostro y la autorización facial. Caja y prefectura NO
   * (Adam, 05-12-2026, b): para ellas la ficha es solo el alumno y sus tutores.
   */
  verRostro: boolean;
  acciones: AccionesDeLaFichaDeAlumno;
  onCerrar: () => void;
}) {
  const [veredicto, setVeredicto] = React.useState<VeredictoFacial | null>(null);
  const [comprobando, setComprobando] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);

  const alumnoId = fila?.id ?? null;

  React.useEffect(() => {
    setVeredicto(null);
    setError(null);
    setComprobando(false);
  }, [alumnoId]);

  async function comprobar() {
    if (!tenantId || !alumnoId) return;
    setComprobando(true);
    setError(null);
    try {
      setVeredicto(await gobiernoPadron.veredictoFacial(tenantId, alumnoId));
    } catch (e) {
      setError(e);
    } finally {
      setComprobando(false);
    }
  }

  const bloqueo = veredicto && !veredicto.permitido ? motivoDelBloqueoEnCristiano(veredicto.motivo) : null;

  return (
    <Dialog
      open={fila !== null}
      onClose={onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="ficha-alumno-titulo"
    >
      {fila && (
        <>
          <DialogTitle id="ficha-alumno-titulo" sx={{ pb: 1 }}>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
              <Iniciales nombre={fila.nombre} tamano={48} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h5" component="span" sx={{ display: 'block', wordBreak: 'break-word' }}>
                  {fila.nombre}
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {fila.grupo || 'Sin grupo'} · {fila.nivelTexto}
                </Typography>
              </Box>
            </Stack>
          </DialogTitle>

          <DialogContent dividers>
            <Stack spacing={2.5}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Chip
                  size="small"
                  variant="outlined"
                  color={fila.activo ? 'success' : 'default'}
                  label={fila.activo ? 'Inscrito' : 'Dado de baja'}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  icon={<BadgeIcon />}
                  label={
                    fila.credencialAlterna
                      ? 'Entra con rostro o credencial'
                      : 'Entra solo con el rostro'
                  }
                />
              </Stack>

              {/* ── Quién responde por él ─────────────────────────────── */}
              <Box>
                <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Quién responde por {fila.nombre.split(' ')[0]}
                </Typography>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  {fila.familia}
                </Typography>

                {fila.tutores.length === 0 && !fila.sinTutor ? (
        <Alert severity="info">
          Es mayor de edad (universidad): decide él mismo quién más ve sus datos y no necesita tutor.
        </Alert>
      ) : fila.sinTutor ? (
                  <Alert severity="error">
                    <AlertTitle>Nadie responde por este alumno</AlertTitle>
                    No tiene ningún tutor vinculado: no hay a quién avisar si pasa algo, nadie puede
                    autorizar el uso de su rostro y su colegiatura no tiene destinatario. Se
                    resuelve en Familias, vinculando un tutor de {fila.familia}.
                  </Alert>
                ) : (
                  <Stack spacing={1} divider={<Divider flexItem />}>
                    {fila.tutores.map((t) => (
                      <Box key={t.id}>
                        <Stack
                          direction="row"
                          spacing={1}
                          alignItems="center"
                          sx={{ flexWrap: 'wrap', gap: 0.5 }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {t.nombre}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                            {t.parentesco}
                          </Typography>
                          {t.puedeConsentir ? (
                            <Chip size="small" color="success" variant="outlined" label="Puede autorizar el rostro" />
                          ) : (
                            <Chip size="small" variant="outlined" label="No puede autorizar" />
                          )}
                          {puedeGestionarVinculos && (
                            <Tooltip
                              title={`Desvincular a ${t.nombre} de ${fila.nombre}. No borra al adulto ni da de baja al alumno.`}
                            >
                              <IconButton
                                size="small"
                                color="error"
                                aria-label={`Desvincular a ${t.nombre} de ${fila.nombre}`}
                                onClick={() => acciones.desvincular(fila, t)}
                              >
                                <LinkOffIcon fontSize="inherit" />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Stack>
                        <Stack
                          direction="row"
                          spacing={2}
                          sx={{ mt: 0.25, flexWrap: 'wrap', gap: 0.5 }}
                        >
                          {t.email && (
                            <Typography
                              variant="caption"
                              component="a"
                              href={`mailto:${t.email}`}
                              sx={{ color: 'var(--ae-texto-suave)', display: 'inline-flex', gap: 0.5, minWidth: 0 }}
                            >
                              <MailIcon fontSize="inherit" /> <span><Correo correo={t.email} /></span>
                            </Typography>
                          )}
                          {t.telefono && (
                            <Typography
                              variant="caption"
                              component="a"
                              href={`tel:${t.telefono}`}
                              sx={{ color: 'var(--ae-texto-suave)', display: 'inline-flex', gap: 0.5, minWidth: 0 }}
                            >
                              <PhoneIcon fontSize="inherit" /> {t.telefono}
                            </Typography>
                          )}
                        </Stack>
                      </Box>
                    ))}
                  </Stack>
                )}

                {verRostro && fila.sinQuienAutorice && (
                  <Alert severity="warning" sx={{ mt: 1 }}>
                    Ninguno de sus tutores tiene facultad para autorizar el uso del rostro. Debe
                    firmarlo quien ejerza la patria potestad o la tutela legal; mientras tanto, este
                    alumno solo puede entrar con credencial.
                  </Alert>
                )}
              </Box>

              {/* ── El rostro (caja y prefectura no lo ven) ───────────── */}
              {verRostro && (
                <Box>
                  <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Autorización del rostro
                  </Typography>

                  {error != null && <EstadoError error={error} compacto />}

                  {veredicto === null ? (
                    <>
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        {fila.autorizoRostro
                          ? 'Según el registro del colegio, un tutor autorizó el uso del rostro.'
                          : 'Según el registro del colegio, todavía no hay autorización.'}
                      </Typography>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<FaceIcon />}
                        disabled={comprobando || !tenantId}
                        onClick={() => void comprobar()}
                      >
                        {comprobando ? 'Comprobando…' : 'Comprobar la autorización completa'}
                      </Button>
                      <Typography
                        variant="caption"
                        sx={{ display: 'block', mt: 0.75, color: 'var(--ae-texto-suave)' }}
                      >
                        El registro del colegio no sabe de avisos de privacidad caducados ni de
                        firmas por un medio que no valga para datos biométricos. La comprobación sí,
                        y es la que decide si el rostro se puede tomar.
                      </Typography>
                    </>
                  ) : veredicto.permitido ? (
                    <Alert severity="success">
                      <AlertTitle>Se puede usar su rostro</AlertTitle>
                      La autorización está firmada, vigente y por quien tiene facultad para darla.
                    </Alert>
                  ) : (
                    <Alert severity="warning">
                      <AlertTitle>{bloqueo?.titulo}</AlertTitle>
                      {bloqueo?.queHacer}
                    </Alert>
                  )}
                </Box>
              )}
            </Stack>
          </DialogContent>

          <DialogActions sx={{ flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
            {puedeGestionar ? (
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button size="small" startIcon={<EditIcon />} onClick={() => acciones.corregir(fila)}>
                  Corregir expediente
                </Button>
                {fila.activo ? (
                  <Button
                    size="small"
                    color="error"
                    startIcon={<PersonOffIcon />}
                    onClick={() => acciones.darDeBaja(fila)}
                  >
                    Dar de baja
                  </Button>
                ) : (
                  <Button
                    size="small"
                    startIcon={<UndoIcon />}
                    onClick={() => acciones.reinscribir(fila)}
                  >
                    Reinscribir
                  </Button>
                )}
              </Stack>
            ) : (
              <span />
            )}
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
              {verRostro && (
                <Button size="small" component={Link} href="/acceso">
                  Ir a Acceso
                </Button>
              )}
              {/* T1-EXPEDIENTE — esta ficha es la vista rápida del control de
                  acceso: consentimiento, rostro y tutores. Lo demás del niño
                  —faltas, calificaciones, tareas y colegiatura— vive en su
                  expediente, que además tiene dirección propia y se puede
                  pegar en un correo. */}
              <Button
                component={Link}
                href={`/alumnos/${fila.id}`}
                variant="contained"
                startIcon={<FolderIcon />}
              >
                Ver expediente completo
              </Button>
              <Button onClick={onCerrar}>Cerrar</Button>
            </Stack>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
