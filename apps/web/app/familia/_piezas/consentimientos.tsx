'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, Button, Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { ConsentimientoDelPortal, HijoPortalFamilia } from '@escuela/dominio';
import { portalFamilia } from '../../../lib/api';
import { Iniciales, useAviso, useConfirmar } from '../../../components/ui';
import { fechaCorta } from '../../../lib/reloj';
import { EnlaceAlAviso } from './aviso-privacidad';
import { PROPOSITO_ROSTRO } from './pendientes';

/**
 * El permiso de entrar con la cara, por hijo.
 *
 * Solo accesos (11-12-2026): el rostro es el único permiso que esta portada
 * ofrece firmar —es el que hace funcionar el torniquete—. Los demás
 * propósitos (aula digital, ficha médica, fotos, estadísticas) salieron del
 * producto con el aula.
 *
 * ── Dos precisiones que la pantalla no puede saltarse ──
 *
 * 1. `GET /familia/consentimientos` devuelve SOLO lo que firmó **este** tutor.
 *    Si el permiso lo dio la madre, el padre ve «Sin autorizar». Por eso el
 *    texto dice «sin autorizar» y nunca «no está autorizado»: afirmar lo
 *    segundo sería mentir con los datos a la vista.
 * 2. Hay tutores con `puedeConsentir: false` —la abuela que recoge, el tío
 *    autorizado—. La API les responde 403 al intentar firmar. Aquí se les
 *    explica antes en vez de dejarles pulsar un botón que va a rebotar.
 *
 * El aviso de privacidad no se repite aquí: se lee en «Privacidad» (enlace
 * abajo) y, justo antes de firmar, en el diálogo de confirmación, que es el
 * instante en que la firma se amarra a la huella del documento (ADR-0005).
 */

export function PermisosDeRostro({
  tenantId,
  hijos,
  consentimientos,
  onCambio,
}: {
  tenantId: string;
  hijos: readonly HijoPortalFamilia[];
  consentimientos: readonly ConsentimientoDelPortal[];
  onCambio: () => Promise<void> | void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  const otorgadoDe = (alumnoId: string) =>
    consentimientos.find(
      (c) => c.alumnoId === alumnoId && c.proposito === PROPOSITO_ROSTRO && c.estado === 'OTORGADO',
    );

  async function autorizar(hijo: HijoPortalFamilia) {
    // El biométrico de un menor no se firma de un clic distraído: se lee primero qué implica.
    const r = await confirmar({
      titulo: `¿Autorizas que ${hijo.persona.nombre} entre con la cara?`,
      descripcion: (
        <Stack spacing={1}>
          <span>
            Su cara se dará de alta en el equipo del torniquete para que pase sin credencial. Aquí no
            se guarda ninguna foto suya.
          </span>
          <span>Puedes retirar el permiso cuando quieras; volverá a entrar con credencial.</span>
          <EnlaceAlAviso tenantId={tenantId} />
        </Stack>
      ),
      textoConfirmar: 'Sí, autorizo',
      textoCancelar: 'Ahora no',
    });
    if (!r.confirmado) return;

    setOcupado(hijo.id);
    try {
      await portalFamilia.otorgarConsentimiento(tenantId, {
        alumnoId: hijo.id,
        proposito: PROPOSITO_ROSTRO,
      });
      aviso.exito(`Listo: ${hijo.persona.nombre} podrá entrar con la cara.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function retirar(hijo: HijoPortalFamilia, c: ConsentimientoDelPortal) {
    const r = await confirmar({
      titulo: '¿Retirar el permiso de rostro?',
      descripcion: `${hijo.persona.nombre} dejará de entrar con la cara y pasará con credencial. Puedes volver a autorizarlo cuando quieras.`,
      destructivo: true,
      textoConfirmar: 'Retirar',
      textoCancelar: 'Dejarlo como está',
    });
    if (!r.confirmado) return;

    setOcupado(hijo.id);
    try {
      await portalFamilia.revocarConsentimiento(tenantId, c.id);
      aviso.exito(`Retirado: ${hijo.persona.nombre} pasará con credencial.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  return (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
        <Stack spacing={2}>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Con tu permiso, pasa el torniquete mirando a la cámara, sin credencial.
          </Typography>

          <Stack spacing={1.5} divider={<Divider flexItem />}>
            {hijos.map((hijo) => {
              const puedeConsentir = hijo.tutores[0]?.puedeConsentir ?? false;
              const otorgado = otorgadoDe(hijo.id);
              const ocupadoAqui = ocupado === hijo.id;
              return (
                <Stack key={hijo.id} direction="row" spacing={1.5} alignItems="center">
                  <Iniciales nombre={hijo.persona.nombre} tamano={36} />
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="h6" component="h3" sx={{ overflowWrap: 'anywhere' }}>
                      {hijo.persona.nombre}
                    </Typography>
                    {otorgado ? (
                      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: 'var(--ae-exito)' }}>
                        <CheckCircleOutlineIcon fontSize="small" aria-hidden />
                        <Typography variant="body2" sx={{ color: 'inherit' }}>
                          {/* La fecha de una firma se lee en la hora del plantel, no en la del teléfono. */}
                          Autorizado el {fechaCorta(otorgado.otorgadoEn)}
                        </Typography>
                      </Stack>
                    ) : (
                      <Typography variant="body2" sx={{ color: puedeConsentir ? 'var(--ae-aviso)' : 'var(--ae-texto-suave)' }}>
                        {puedeConsentir ? 'Sin autorizar' : 'Lo autoriza otro tutor'}
                      </Typography>
                    )}
                  </Box>
                  {puedeConsentir && (
                    <Button
                      variant="outlined"
                      color={otorgado ? 'inherit' : 'primary'}
                      disabled={ocupadoAqui}
                      onClick={() => void (otorgado ? retirar(hijo, otorgado) : autorizar(hijo))}
                      aria-label={
                        otorgado
                          ? `Retirar el permiso de rostro de ${hijo.persona.nombre}`
                          : `Autorizar el rostro de ${hijo.persona.nombre}`
                      }
                      sx={{
                        flexShrink: 0,
                        minWidth: 96,
                        ...(otorgado && {
                          borderColor: 'var(--ae-borde-fuerte)',
                          color: 'var(--ae-texto)',
                          '&:hover': { borderColor: 'var(--ae-texto-suave)', bgcolor: 'var(--ae-superficie-hundida)' },
                        }),
                      }}
                    >
                      {otorgado ? 'Retirar' : 'Autorizar'}
                    </Button>
                  )}
                </Stack>
              );
            })}
          </Stack>

          <Button
            component={Link}
            href="/privacidad"
            size="small"
            endIcon={<ChevronRightIcon />}
            sx={{ alignSelf: 'flex-start' }}
          >
            Aviso de privacidad
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
