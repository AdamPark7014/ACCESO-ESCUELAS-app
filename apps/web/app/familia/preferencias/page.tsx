'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import Link from 'next/link';
import type { CanalNotificacion } from '@escuela/dominio';
import { avisosEscolares, type PreferenciaDeCanal } from '../../../lib/api';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  IconoModulo,
  Pagina,
  useAviso,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { aspectoDeAviso } from '../_piezas/aspecto-aviso';
import { TIPOS_DE_ACCESO } from '../_piezas/avisos';

const ETIQUETA_CANAL: Record<CanalNotificacion, string> = {
  INAPP: 'En el portal',
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  CORREO: 'Correo',
  /* «Notificación al celular» y no «Push»: una madre no tiene por qué saber esa palabra, y «En el portal» ya está
     tomado por el aviso que se lee entrando aquí. La distinción que importa es dónde le va a sonar. */
  PUSH: 'Notificación al celular',
};

/** Solo los avisos que el producto todavía manda (entradas, salidas, inasistencia, pagos, permisos y resumen), en ese orden. */
function deAcceso(lista: readonly PreferenciaDeCanal[]): PreferenciaDeCanal[] {
  const porTipo = new Map(lista.map((p) => [p.tipo as string, p]));
  return TIPOS_DE_ACCESO.flatMap((t) => porTipo.get(t) ?? []);
}

/**
 * Qué canales quiere la familia para cada tipo de aviso.
 * Vaciar todos = «no me mandes esto» (baja voluntaria), distinto de no haber
 * elegido nunca (omisión).
 */
export default function PreferenciasAvisosPage() {
  const yo = useUsuario();
  const aviso = useAviso();
  const tenantId = yo?.tenantId;
  const tutorId = yo?.tutorId;

  const [lista, setLista] = React.useState<PreferenciaDeCanal[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [guardando, setGuardando] = React.useState<string | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId || !tutorId) return;
    setError(null);
    try {
      setLista(deAcceso(await avisosEscolares.preferencias(tenantId, tutorId)));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, tutorId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  async function toggle(pref: PreferenciaDeCanal, canal: CanalNotificacion, on: boolean) {
    if (!tenantId || !tutorId) return;
    const siguientes = on
      ? [...new Set([...pref.canales, canal])]
      : pref.canales.filter((c) => c !== canal);
    setGuardando(pref.tipo);
    try {
      const out = await avisosEscolares.guardarPreferencia(tenantId, pref.tipo, siguientes, tutorId);
      setLista((prev) => prev?.map((p) => (p.tipo === out.tipo ? out : p)) ?? [out]);
      if (out.bajaVoluntaria) {
        aviso.exito(`Ya no recibirás «${aspectoDeAviso(out.tipo).que}». Marca un canal para volver a recibirlo.`);
      }
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(null);
    }
  }

  async function restablecer(tipo: string) {
    if (!tenantId || !tutorId) return;
    setGuardando(tipo);
    try {
      const out = await avisosEscolares.restablecerPreferencia(tenantId, tipo, tutorId);
      setLista((prev) => prev?.map((p) => (p.tipo === out.tipo ? out : p)) ?? [out]);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(null);
    }
  }

  if (!tutorId) {
    return (
      <Pagina titulo="Cómo te avisamos">
        <EstadoVacio
          titulo="Tu cuenta no tiene hijos vinculados"
          descripcion="Esta pantalla es para papás y mamás."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Cómo te avisamos"
      descripcion="Elige por dónde te avisa el colegio. Si no marcas ninguno, no te llega."
      // Un arreglo y no un fragmento: `Breadcrumbs` pone el separador entre sus hijos, y un fragmento es uno solo.
      migas={[
        <Link key="familia" href="/familia" style={{ color: 'var(--ae-enlace)' }}>
          Mi familia
        </Link>,
        <Link key="avisos" href="/familia/avisos" style={{ color: 'var(--ae-enlace)' }}>
          Mis avisos
        </Link>,
      ]}
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {!lista && !error ? <Cargando /> : null}
      {lista && lista.length === 0 ? (
        <EstadoVacio titulo="Aún no hay canales que elegir" descripcion="El colegio los activa. Intenta más tarde." />
      ) : null}
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, alignItems: 'start' }}>
        {lista?.map((pref) => {
          const aspecto = aspectoDeAviso(pref.tipo);
          return (
            <Card key={pref.tipo} component="article">
              <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <IconoModulo modulo={aspecto.modulo} tamano={36}>
                      {aspecto.icono}
                    </IconoModulo>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="h6" component="h2">
                        {aspecto.que}
                      </Typography>
                      {/* Solo se dice algo cuando algo cambió: «lo manda el colegio» en las seis tarjetas era relleno. */}
                      {pref.bajaVoluntaria || pref.origen !== 'omision' ? (
                        <Typography
                          variant="body2"
                          sx={{ color: pref.bajaVoluntaria ? 'var(--ae-aviso)' : 'var(--ae-texto-suave)' }}
                        >
                          {pref.bajaVoluntaria ? 'No te llegará' : 'Tu elección'}
                        </Typography>
                      ) : null}
                    </Box>
                  </Stack>
                  {/* Un chip por canal, marcado = te avisa por ahí. En el teléfono caben en una o dos líneas, en vez de una columna
                      de casillas por cada tipo de aviso. */}
                  <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0} sx={{ gap: 1 }} role="group" aria-label={`Canales para ${aspecto.que}`}>
                    {pref.permitidos.map((canal) => {
                      const activo = pref.canales.includes(canal);
                      return (
                        <Chip
                          key={canal}
                          label={ETIQUETA_CANAL[canal] ?? canal}
                          clickable
                          color={activo ? 'primary' : 'default'}
                          variant={activo ? 'filled' : 'outlined'}
                          icon={activo ? <CheckIcon /> : undefined}
                          disabled={guardando === pref.tipo}
                          onClick={() => void toggle(pref, canal, !activo)}
                          aria-pressed={activo}
                        />
                      );
                    })}
                  </Stack>
                  {pref.origen === 'preferencia' || pref.bajaVoluntaria ? (
                    <Box>
                      <Button
                        size="small"
                        disabled={guardando === pref.tipo}
                        onClick={() => void restablecer(pref.tipo)}
                      >
                        Volver a lo del colegio
                      </Button>
                    </Box>
                  ) : null}
                </Stack>
              </CardContent>
            </Card>
          );
        })}
      </Box>
    </Pagina>
  );
}
