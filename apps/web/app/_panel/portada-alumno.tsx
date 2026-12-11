'use client';

import * as React from 'react';
import { Box, Button, Card, Chip, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import FamilyIcon from '@mui/icons-material/FamilyRestroomOutlined';
import PaymentsIcon from '@mui/icons-material/PaymentsOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';
import Link from 'next/link';

import { useUsuario } from '../../components/sesion-guard';
import { Cargando, EstadoError, IconoModulo, Iniciales, Pagina, usePermisos } from '../../components/ui';
import { colegiaturas, type EstadoDeCuentaColegio } from '../../lib/api';
import { nivelLegible, numero, pesos } from '../../lib/formato';
import { nombreDePila } from '../../lib/nombre';
import { fechaCorta, fechaLarga } from '../../lib/reloj';

import { plural, saludoDelDia } from './comun';

/**
 * La portada del alumno (11-12-2026). Antes mandaba a `/mi-aula`, que ya no existe.
 *
 * Un alumno con cuenta propia solo tiene dos cosas que hacer aquí: saber cómo está su
 * colegiatura —si es él quien la paga— y entender qué hace el sistema por él. Nada de
 * calificaciones ni tareas: QuillSlate controla accesos y cobra.
 *
 * Solo el universitario paga su colegiatura (`puedePagarColegiaturas` ya lo resuelve por nivel):
 * al de prepa el servidor le contesta 403 en el estado de cuenta, así que ni se le pide. Su
 * tarjeta de dinero no existe; en su lugar la línea de abajo dice quién la paga.
 */

/** Cuántos cargos se enseñan antes de mandar a la pantalla de Colegiaturas. */
const CARGOS_A_LA_VISTA = 3;

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'sin-dinero' }
  | { tipo: 'listo'; cuenta: EstadoDeCuentaColegio['hijos'][number]; vencidoCentavos: number; totalHoyCentavos: number }
  | { tipo: 'error'; error: unknown };

export function PortadaAlumno() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const tenantId = yo?.tenantId ?? null;
  const paga = permisos.puedePagarColegiaturas;

  const [estado, setEstado] = React.useState<Estado>({ tipo: 'cargando' });
  const [intento, setIntento] = React.useState(0);

  React.useEffect(() => {
    if (!tenantId) return;
    if (!paga) {
      setEstado({ tipo: 'sin-dinero' });
      return;
    }
    let vivo = true;
    setEstado({ tipo: 'cargando' });
    colegiaturas.estadoDeCuenta(tenantId).then(
      (r) => {
        if (!vivo) return;
        // A un alumno el servidor le devuelve solo su propia cuenta.
        const cuenta = r.hijos[0];
        setEstado(
          cuenta
            ? { tipo: 'listo', cuenta, vencidoCentavos: r.vencidoCentavos, totalHoyCentavos: r.totalHoyCentavos }
            : { tipo: 'sin-dinero' },
        );
      },
      (error: unknown) => vivo && setEstado({ tipo: 'error', error }),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, paga, intento]);

  const pila = nombreDePila(yo?.nombre);
  const nivel = yo?.nivelAlumno ? nivelLegible(yo.nivelAlumno) : null;
  const grupo = estado.tipo === 'listo' ? estado.cuenta.grupo : null;

  return (
    <Pagina
      titulo={pila ? `${saludoDelDia()}, ${pila}` : saludoDelDia()}
      descripcion={
        <Box
          component="span"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            color: 'var(--ae-texto)',
            fontWeight: 600,
            '&::first-letter': { textTransform: 'uppercase' },
          }}
        >
          <EventIcon sx={{ fontSize: 16, color: 'var(--ae-texto-tenue)' }} aria-hidden />
          {fechaLarga(new Date(), { conAno: false })}
        </Box>
      }
    >
      {/* ══ QUIÉN ERES ═══════════════════════════════════════════════════ */}
      <Card component="section" aria-label="Tu cuenta" sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <Iniciales nombre={yo?.nombre ?? 'Alumno'} tamano={56} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" component="p" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
              {yo?.nombre ?? 'Alumno'}
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
              {[nivel, grupo].filter(Boolean).join(' · ') || 'Alumno'}
            </Typography>
          </Box>
        </Stack>
      </Card>

      {/* ══ TU COLEGIATURA, SOLO SI LA PAGAS TÚ ═════════════════════════ */}
      {paga && (
        <>
          {estado.tipo === 'cargando' && <Cargando etiqueta="Buscando tu estado de cuenta…" alto={200} />}
          {estado.tipo === 'error' && <EstadoError error={estado.error} onReintentar={() => setIntento((n) => n + 1)} />}
          {estado.tipo === 'listo' && <TarjetaDeColegiatura estado={estado} />}
        </>
      )}

      {/* ══ QUÉ HACE QUILLSLATE POR TI ══════════════════════════════════ */}
      <Card component="section" aria-labelledby="que-hace" sx={{ p: { xs: 2, sm: 2.5 } }}>
        <Typography variant="h5" component="h2" id="que-hace" sx={{ mb: 1.5 }}>
          Qué hace QuillSlate por ti
        </Typography>
        <Stack component="ul" spacing={2} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          <Dato modulo="acceso" icono={<DoorIcon />}>
            Cuando cruzas el torniquete queda registrada tu entrada o tu salida, y se le avisa a tu familia.
          </Dato>
          {paga ? (
            <Dato modulo="dinero" icono={<PaymentsIcon />}>
              Tu colegiatura la pagas tú, aquí mismo: ves lo que debes, lo pagas en línea y guardas tu recibo.
            </Dato>
          ) : (
            <Dato modulo="familias" icono={<FamilyIcon />}>
              Tu colegiatura la ve y la paga tu tutor desde su cuenta; tú no tienes que hacer nada.
            </Dato>
          )}
        </Stack>
      </Card>
    </Pagina>
  );
}

function Dato({
  modulo,
  icono,
  children,
}: {
  modulo: React.ComponentProps<typeof IconoModulo>['modulo'];
  icono: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Stack component="li" direction="row" spacing={1.5} alignItems="flex-start">
      <IconoModulo modulo={modulo} tamano={36}>
        {icono}
      </IconoModulo>
      <Typography variant="body2" sx={{ maxWidth: '58ch', pt: '7px' }}>
        {children}
      </Typography>
    </Stack>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   Tu colegiatura
   ══════════════════════════════════════════════════════════════════════════ */

function TarjetaDeColegiatura({ estado }: { estado: Extract<Estado, { tipo: 'listo' }> }) {
  const { cuenta, vencidoCentavos, totalHoyCentavos } = estado;
  const pendientes = [...cuenta.pendientes].sort((a, b) => a.venceEn.localeCompare(b.venceEn));
  const alCorriente = pendientes.length === 0;
  const ultimo = cuenta.pagados[0] ?? null;
  const proximo = pendientes.find((p) => !p.vencido) ?? null;

  return (
    <Card component="section" aria-labelledby="tu-colegiatura" sx={{ p: { xs: 2, sm: 2.5 } }}>
      <Stack spacing={2}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <IconoModulo modulo="dinero" tamano={36}>
            <PaymentsIcon />
          </IconoModulo>
          <Typography variant="h5" component="h2" id="tu-colegiatura" sx={{ flex: 1 }}>
            Tu colegiatura
          </Typography>
          {alCorriente ? (
            <Chip size="small" color="success" icon={<CheckCircleIcon />} label="Al corriente" />
          ) : vencidoCentavos > 0 ? (
            <Chip size="small" color="error" label="Con pagos vencidos" />
          ) : null}
        </Stack>

        {alCorriente ? (
          <Box>
            <Typography variant="body1" sx={{ fontWeight: 600 }}>
              No debes nada por ahora.
            </Typography>
            {ultimo && (
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Tu último pago fue {ultimo.pagadoEn ? `el ${fechaCorta(ultimo.pagadoEn)}` : 'reciente'}: {ultimo.descripcion.toLowerCase()}, {pesos(ultimo.montoCentavos)}.
              </Typography>
            )}
          </Box>
        ) : (
          <>
            <Box>
              <Typography
                variant="h2"
                component="p"
                className="ae-cifras"
                sx={{
                  fontSize: { xs: 'var(--ae-texto-xl)', sm: 'var(--ae-texto-xl-alto)' },
                  fontWeight: 700,
                  lineHeight: 'var(--ae-interlinea-apretada)',
                  color: vencidoCentavos > 0 ? 'var(--ae-peligro)' : 'var(--ae-texto)',
                  whiteSpace: 'nowrap',
                }}
              >
                {pesos(totalHoyCentavos)}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
                {numero(pendientes.length)} {plural(pendientes.length, 'pago pendiente', 'pagos pendientes')}
                {vencidoCentavos > 0 ? `, ${pesos(vencidoCentavos)} ya vencido` : ''}
                {proximo ? `. El próximo vence el ${fechaCorta(proximo.venceEn)}` : ''}.
              </Typography>
            </Box>

            <Stack component="ul" sx={{ listStyle: 'none', m: 0, p: 0, borderTop: '1px solid var(--ae-borde)' }}>
              {pendientes.slice(0, CARGOS_A_LA_VISTA).map((p) => (
                <Stack
                  component="li"
                  key={p.id}
                  direction="row"
                  alignItems="center"
                  spacing={1.5}
                  sx={{ minHeight: 56, py: 0.75, borderBottom: '1px solid var(--ae-borde)' }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                      {p.descripcion}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ color: p.vencido ? 'var(--ae-peligro)' : 'var(--ae-texto-suave)' }}
                    >
                      {p.vencido ? 'Venció' : 'Vence'} el {fechaCorta(p.venceEn)}
                    </Typography>
                  </Box>
                  <Typography variant="body2" className="ae-cifras" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {pesos(p.totalCentavos)}
                  </Typography>
                </Stack>
              ))}
              {pendientes.length > CARGOS_A_LA_VISTA && (
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', pt: 1 }}>
                  y {numero(pendientes.length - CARGOS_A_LA_VISTA)} más en Colegiaturas.
                </Typography>
              )}
            </Stack>
          </>
        )}

        <Box>
          <Button component={Link} href="/colegiaturas" variant={alCorriente ? 'outlined' : 'contained'}>
            {alCorriente ? 'Ver mis pagos y recibos' : 'Ir a pagar'}
          </Button>
        </Box>
      </Stack>
    </Card>
  );
}
