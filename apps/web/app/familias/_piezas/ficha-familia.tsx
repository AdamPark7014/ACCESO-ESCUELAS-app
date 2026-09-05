'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from '@mui/material';
import LinkIcon from '@mui/icons-material/AddLinkOutlined';
import MailIcon from '@mui/icons-material/MailOutline';
import PersonAddIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';

import { Iniciales } from '../../../components/ui';
import { nivelLegible, type FilaFamilia } from './censo';

/* ══════════════════════════════════════════════════════════════════════════
   LA FICHA DE UNA FAMILIA

   Contesta las tres preguntas de la pantalla, sobre una familia concreta:

     ¿Quién responde por este niño?  → cada hijo con sus adultos y su parentesco
     ¿Cómo lo contacto?              → teléfono y correo, pulsables
     ¿Qué hijos tiene en el colegio? → la lista, con grupo y situación

   Y enseña lo que la lista de tarjetas nunca dijo: qué adultos NO tienen
   acceso al portal, y qué hijos no tienen a nadie vinculado. Las dos cosas son
   trabajo pendiente de la secretaría, no detalles.
   ══════════════════════════════════════════════════════════════════════════ */

export function FichaDeFamilia({
  familia,
  puedeGestionar,
  hayPadron,
  onCerrar,
  onAgregarTutor,
  onVincular,
}: {
  familia: FilaFamilia | null;
  puedeGestionar: boolean;
  /** `false` cuando no se pudo leer el padrón: no se afirma nada de los vínculos. */
  hayPadron: boolean;
  onCerrar: () => void;
  onAgregarTutor: () => void;
  onVincular: () => void;
}) {
  return (
    <Dialog
      open={familia !== null}
      onClose={onCerrar}
      fullWidth
      maxWidth="md"
      aria-labelledby="ficha-familia-titulo"
    >
      {familia && (
        <>
          <DialogTitle id="ficha-familia-titulo" sx={{ pb: 1 }}>
            <Stack direction="row" spacing={2} alignItems="center" sx={{ minWidth: 0 }}>
              <Iniciales nombre={familia.nombre} tamano={48} />
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  variant="h5"
                  component="span"
                  sx={{ display: 'block', wordBreak: 'break-word' }}
                >
                  {familia.nombre}
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {familia.tutores.length === 1 ? '1 adulto' : `${familia.tutores.length} adultos`} ·{' '}
                  {familia.hijos.length === 1 ? '1 hijo' : `${familia.hijos.length} hijos`} en el colegio
                </Typography>
              </Box>
            </Stack>
          </DialogTitle>

          <DialogContent dividers>
            <Stack spacing={3}>
              {/* ── Adultos ────────────────────────────────────────────── */}
              <Box component="section">
                <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Quién responde
                </Typography>

                {familia.sinTutores ? (
                  <Alert severity="error" sx={{ mt: 1 }}>
                    <AlertTitle>Ningún adulto registrado</AlertTitle>
                    No hay a quién llamar si pasa algo con estos niños, nadie puede autorizar el uso
                    de su rostro y la colegiatura no tiene destinatario.
                  </Alert>
                ) : (
                  <Stack spacing={1.5} sx={{ mt: 1 }}>
                    {familia.tutores.map((t) => (
                      <Card key={t.id} variant="outlined">
                        <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                          <Stack
                            direction={{ xs: 'column', sm: 'row' }}
                            spacing={1}
                            justifyContent="space-between"
                            alignItems={{ sm: 'center' }}
                          >
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body1" sx={{ fontWeight: 600 }}>
                                {t.nombre}
                              </Typography>
                              <Stack
                                direction="row"
                                spacing={2}
                                sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.25 }}
                              >
                                <Typography
                                  variant="caption"
                                  component="a"
                                  href={`mailto:${t.email}`}
                                  sx={{
                                    color: 'var(--ae-texto-suave)',
                                    display: 'inline-flex',
                                    gap: 0.5,
                                    wordBreak: 'break-all',
                                  }}
                                >
                                  <MailIcon fontSize="inherit" /> {t.email}
                                </Typography>
                                {t.telefono && (
                                  <Typography
                                    variant="caption"
                                    component="a"
                                    href={`tel:${t.telefono}`}
                                    sx={{
                                      color: 'var(--ae-texto-suave)',
                                      display: 'inline-flex',
                                      gap: 0.5,
                                    }}
                                  >
                                    <PhoneIcon fontSize="inherit" /> {t.telefono}
                                  </Typography>
                                )}
                              </Stack>
                            </Box>
                            <Stack
                              direction="row"
                              spacing={0.5}
                              sx={{ flexWrap: 'wrap', gap: 0.5, flexShrink: 0 }}
                            >
                              {hayPadron && (
                                <Chip
                                  size="small"
                                  variant="outlined"
                                  color={t.hijosVinculados === 0 ? 'warning' : 'default'}
                                  label={
                                    t.hijosVinculados === 0
                                      ? 'Sin hijos vinculados'
                                      : `${t.hijosVinculados} ${t.hijosVinculados === 1 ? 'hijo' : 'hijos'}`
                                  }
                                />
                              )}
                              <Chip
                                size="small"
                                color={t.conPortal ? 'success' : t.portalDesactivado ? 'error' : 'warning'}
                                variant="outlined"
                                label={
                                  t.conPortal
                                    ? 'Entra al portal'
                                    : t.portalDesactivado
                                      ? 'Acceso desactivado'
                                      : 'Sin acceso al portal'
                                }
                              />
                            </Stack>
                          </Stack>
                        </CardContent>
                      </Card>
                    ))}
                  </Stack>
                )}

                {familia.sinPortal > 0 && (
                  <Alert severity="warning" sx={{ mt: 1.5 }}>
                    {familia.sinPortal === 1
                      ? 'Un adulto de esta familia no tiene acceso al portal:'
                      : `${familia.sinPortal} adultos de esta familia no tienen acceso al portal:`}{' '}
                    no reciben los avisos del colegio, no pueden autorizar el uso del rostro desde
                    casa y no pueden pagar en línea. El acceso se crea al agregarlos; a estos hay
                    que dárselo desde la administración de cuentas.
                  </Alert>
                )}
              </Box>

              {/* ── Hijos ──────────────────────────────────────────────── */}
              <Box component="section">
                <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Hijos en el colegio
                </Typography>

                {familia.sinHijos ? (
                  <Alert severity="info" sx={{ mt: 1 }}>
                    Esta familia todavía no tiene ningún hijo dado de alta. Mientras no lo tenga, no
                    aparece en las listas de clase ni se le emite colegiatura.
                  </Alert>
                ) : (
                  <Stack spacing={1.5} sx={{ mt: 1 }}>
                    {familia.hijos.map((h) => (
                      <Card key={h.id} variant="outlined">
                        <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                          <Stack direction="row" spacing={1.5} alignItems="flex-start">
                            <Iniciales nombre={h.nombre} tamano={32} />
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Stack
                                direction="row"
                                spacing={1}
                                alignItems="center"
                                sx={{ flexWrap: 'wrap', gap: 0.5 }}
                              >
                                <Typography variant="body1" sx={{ fontWeight: 600 }}>
                                  {h.nombre}
                                </Typography>
                                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                                  {h.grupo || nivelLegible(h.nivel)}
                                </Typography>
                                {!h.activo && <Chip size="small" variant="outlined" label="Baja" />}
                              </Stack>

                              {!hayPadron ? (
                                <Typography
                                  variant="caption"
                                  sx={{ color: 'var(--ae-texto-tenue)', display: 'block', mt: 0.5 }}
                                >
                                  Tu cuenta no puede consultar quién responde por cada alumno.
                                </Typography>
                              ) : h.sinTutor ? (
                                <Typography
                                  variant="caption"
                                  sx={{ color: 'var(--ae-peligro)', display: 'block', mt: 0.5, fontWeight: 600 }}
                                >
                                  Nadie está vinculado a este niño todavía.
                                </Typography>
                              ) : (
                                <Stack
                                  direction="row"
                                  spacing={0.5}
                                  sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}
                                >
                                  {h.tutores.map((r) => (
                                    <Chip
                                      key={r.id}
                                      size="small"
                                      variant="outlined"
                                      color={r.puedeConsentir ? 'success' : 'default'}
                                      label={`${r.nombre} · ${r.parentesco}`}
                                    />
                                  ))}
                                </Stack>
                              )}

                              {h.sinQuienAutorice && (
                                <Typography
                                  variant="caption"
                                  sx={{ color: 'var(--ae-aviso)', display: 'block', mt: 0.5 }}
                                >
                                  Ninguno de sus adultos puede autorizar el uso de su rostro.
                                </Typography>
                              )}
                            </Box>
                          </Stack>
                        </CardContent>
                      </Card>
                    ))}
                  </Stack>
                )}
              </Box>
            </Stack>
          </DialogContent>

          <DialogActions sx={{ flexWrap: 'wrap', gap: 1, justifyContent: 'space-between' }}>
            {puedeGestionar ? (
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button size="small" startIcon={<PersonAddIcon />} onClick={onAgregarTutor}>
                  Agregar adulto
                </Button>
                <Button
                  size="small"
                  startIcon={<LinkIcon />}
                  onClick={onVincular}
                  disabled={familia.sinTutores || familia.sinHijos}
                >
                  Vincular con un hijo
                </Button>
                <Button
                  size="small"
                  component={Link}
                  href={`/alumnos?nuevo=${encodeURIComponent(familia.id)}`}
                  startIcon={<SchoolIcon />}
                >
                  Dar de alta a un hijo
                </Button>
              </Stack>
            ) : (
              <span />
            )}
            <Button onClick={onCerrar} variant="contained">
              Cerrar
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
