'use client';

/**
 * El dictamen de un paso, explicado: qué cuenta, si se avisa a la familia,
 * qué alertas salen y, regla por regla, por qué aplicó o no. Es la respuesta
 * a «¿por qué a mi hijo le salió retardo?» sin abrir el código.
 */
import * as React from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckCircle';
import RemoveIcon from '@mui/icons-material/RemoveCircleOutline';
import NotificationsIcon from '@mui/icons-material/NotificationsActiveOutlined';
import NotificationsOffIcon from '@mui/icons-material/NotificationsOffOutlined';
import WarningIcon from '@mui/icons-material/WarningAmberOutlined';
import type { ResultadoSimulacion } from '../../../lib/api';
import { DIAS_CORTOS, EFECTOS } from './describir';

const CLASIF: Record<string, { t: string; color: string; fondo: string }> = {
  ENTRADA: { t: 'Entrada puntual', color: 'var(--ae-acceso-permitido)', fondo: 'var(--ae-acceso-permitido-fondo)' },
  RETARDO: { t: 'Retardo', color: 'var(--ae-acceso-retardo)', fondo: 'var(--ae-acceso-retardo-fondo)' },
  SALIDA: { t: 'Salida (siempre libre)', color: 'var(--ae-info)', fondo: 'var(--ae-info-fondo)' },
  NINGUNA: { t: 'No cuenta', color: 'var(--ae-texto-suave)', fondo: 'var(--ae-superficie-hundida)' },
};

export function ResultadoDictamen({
  resultado: { paso, dictamen },
  compacto = false,
}: {
  resultado: ResultadoSimulacion;
  compacto?: boolean;
}) {
  const c = dictamen.clasificacion ? CLASIF[dictamen.clasificacion] : null;
  const base = paso.clasificacionBase ? CLASIF[paso.clasificacionBase] : null;
  return (
    <Stack spacing={2} aria-live="polite">
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: { xs: '1fr', sm: compacto ? '1fr 1fr' : 'repeat(3, 1fr)' },
        }}
      >
        <Tarjeta titulo="Cómo cuenta">
          {c ? (
            <>
              <Chip label={c.t} sx={{ bgcolor: c.fondo, color: c.color, fontWeight: 700, alignSelf: 'flex-start' }} />
              {dictamen.clasificacionAjustada && base && (
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Sin reglas habría sido «{base.t.toLowerCase()}»
                  {paso.minutosTarde !== null ? ` (${paso.minutosTarde} min tarde)` : ''}.
                </Typography>
              )}
              {!dictamen.clasificacionAjustada && paso.clasificacionBase === 'RETARDO' && paso.minutosTarde !== null && (
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {paso.minutosTarde} min después de la hora límite de su nivel.
                </Typography>
              )}
            </>
          ) : (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Docentes y personal no llevan asistencia aquí; solo pasan por las reglas.
            </Typography>
          )}
        </Tarjeta>
        <Tarjeta titulo="Aviso a la familia">
          <Stack direction="row" spacing={1} alignItems="center">
            {dictamen.avisarTutor ? (
              <NotificationsIcon sx={{ color: 'var(--ae-exito)' }} />
            ) : (
              <NotificationsOffIcon sx={{ color: 'var(--ae-texto-suave)' }} />
            )}
            <Typography sx={{ fontWeight: 600 }}>
              {dictamen.avisarTutor ? 'Sí se avisa' : paso.tipoPersona === 'ALUMNO' ? 'No se avisa' : 'No aplica'}
            </Typography>
          </Stack>
        </Tarjeta>
        <Tarjeta titulo="Alertas">
          {dictamen.alertas.length === 0 ? (
            <Typography sx={{ fontWeight: 600, color: 'var(--ae-texto-suave)' }}>Ninguna</Typography>
          ) : (
            dictamen.alertas.map((a) => (
              <Stack key={a.reglaId} direction="row" spacing={1} alignItems="flex-start">
                <WarningIcon
                  fontSize="small"
                  sx={{ mt: 0.25, color: a.severidad === 'URGENTE' ? 'var(--ae-peligro)' : 'var(--ae-aviso)' }}
                />
                <Typography variant="body2">{a.mensaje}</Typography>
              </Stack>
            ))
          )}
        </Tarjeta>
      </Box>

      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
        Paso simulado: {DIAS_CORTOS[paso.diaSemana]} {paso.fecha} a las {paso.hora}
        {paso.personaNombre ? ` · ${paso.personaNombre}` : ''}
        {paso.diaNoLaborable ? ' · día sin clases' : ''}
      </Typography>

      {dictamen.traza.length > 0 && (
        <Box>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 1 }}>
            Regla por regla
          </Typography>
          <Stack component="ol" spacing={0.75} sx={{ listStyle: 'none', p: 0, m: 0 }}>
            {dictamen.traza.map((t) => {
              const actuo = dictamen.reglasAplicadas.includes(t.reglaId);
              return (
                <Stack
                  key={t.reglaId}
                  component="li"
                  direction="row"
                  spacing={1}
                  alignItems="flex-start"
                  sx={{
                    p: 1,
                    borderRadius: 'var(--ae-radio-sm)',
                    bgcolor: actuo ? 'var(--ae-exito-fondo)' : 'transparent',
                  }}
                >
                  {t.aplico ? (
                    <CheckIcon fontSize="small" sx={{ mt: 0.25, color: actuo ? 'var(--ae-exito)' : 'var(--ae-texto-tenue)' }} />
                  ) : (
                    <RemoveIcon fontSize="small" sx={{ mt: 0.25, color: 'var(--ae-texto-tenue)' }} />
                  )}
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {t.reglaNombre}{' '}
                      <Typography component="span" variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                        · {EFECTOS[t.efecto].titulo}
                      </Typography>
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {t.motivo}
                    </Typography>
                  </Box>
                </Stack>
              );
            })}
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

function Tarjeta({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <Stack
      spacing={1}
      sx={{ p: 1.5, borderRadius: 'var(--ae-radio-md)', border: '1px solid var(--ae-borde)', bgcolor: 'var(--ae-superficie)' }}
    >
      <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)', lineHeight: 1.2 }}>
        {titulo}
      </Typography>
      {children}
    </Stack>
  );
}
