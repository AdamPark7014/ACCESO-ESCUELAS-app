'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  FormControlLabel,
  FormGroup,
  Stack,
  Typography,
} from '@mui/material';
import Link from 'next/link';
import type { CanalNotificacion, TipoNotificacion } from '@escuela/dominio';
import { avisosEscolares, type PreferenciaDeCanal } from '../../../lib/api';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  useAviso,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';

const ETIQUETA_TIPO: Record<TipoNotificacion, string> = {
  ENTRADA: 'Entrada al plantel',
  SALIDA: 'Salida del plantel',
  INASISTENCIA: 'Inasistencia',
  TAREA: 'Tarea',
  CALIFICACION: 'Calificación',
  BOLETA: 'Boleta',
  REUNION: 'Reunión',
  COBRO: 'Pagos',
  CONSENTIMIENTO: 'Permisos y privacidad',
  DIGEST_SEMANAL: 'Resumen semanal',
  CONDUCTA: 'Reportes de conducta',
  COMUNICADO: 'Comunicados de la escuela',
  MENSAJE: 'Mensajes de los maestros',
  FALTA_A_CLASE: 'Entró pero no está en clase',
  RESUMEN_DIARIO: 'Resumen del día (7 pm)',
};

const ETIQUETA_CANAL: Record<CanalNotificacion, string> = {
  INAPP: 'En el portal',
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  CORREO: 'Correo',
  /* «En el teléfono» y no «Push»: una madre no tiene por qué saber esa
     palabra, y «En el portal» ya está tomado por el aviso que se lee entrando
     aquí. La distinción que importa para quien elige es dónde le va a sonar. */
  PUSH: 'En el teléfono',
};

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
      setLista(await avisosEscolares.preferencias(tenantId, tutorId));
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
      const out = await avisosEscolares.guardarPreferencia(
        tenantId,
        pref.tipo,
        siguientes,
        tutorId,
      );
      setLista((prev) => prev?.map((p) => (p.tipo === out.tipo ? out : p)) ?? [out]);
      if (out.bajaVoluntaria) {
        aviso.exito(
          `Ya no recibirás avisos de «${ETIQUETA_TIPO[out.tipo as TipoNotificacion] ?? out.tipo}». Activa un canal o restablece la omisión para volver.`,
        );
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
      <Pagina titulo="Canales de aviso" descripcion="Solo familias con expediente de tutor.">
        <EstadoVacio titulo="Sin expediente" descripcion="Tu cuenta no está vinculada a una familia." />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Canales de aviso"
      descripcion="Elige cómo te avisa el colegio. Vaciar un tipo es pedir que no te lo manden."
      migas={
        <>
          <Link href="/familia" style={{ color: 'var(--ae-enlace)' }}>
            Mi familia
          </Link>
          <Link href="/familia/avisos" style={{ color: 'var(--ae-enlace)' }}>
            Mis avisos
          </Link>
        </>
      }
      acciones={
        <Button component={Link} href="/familia/avisos" variant="text">
          Ver bandeja
        </Button>
      }
    >
      {error ? <EstadoError error={error} onReintentar={cargar} /> : null}
      {!lista && !error ? <Cargando /> : null}
      {lista && lista.length === 0 ? (
        <EstadoVacio titulo="Sin tipos" descripcion="El servidor no devolvió preferencias." />
      ) : null}
      <Stack spacing={1.5}>
        {lista?.map((pref) => (
          <Card key={pref.tipo} component="article">
            <CardContent>
              <Stack spacing={1}>
                <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1}>
                  <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
                    {ETIQUETA_TIPO[pref.tipo] ?? pref.tipo}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                    {pref.bajaVoluntaria
                      ? 'Baja voluntaria — no te llegará nada de esto'
                      : pref.origen === 'omision'
                        ? 'Por omisión del colegio'
                        : 'Tu elección'}
                  </Typography>
                </Stack>
                {pref.bajaVoluntaria ? (
                  <Alert severity="warning" sx={{ py: 0.5 }}>
                    Pediste no recibir este tipo de aviso. Marca al menos un canal o pulsa «Volver
                    a la omisión» para reactivarlo.
                  </Alert>
                ) : null}
                <FormGroup>
                  {pref.permitidos.map((canal) => (
                    <FormControlLabel
                      key={canal}
                      control={
                        <Checkbox
                          checked={pref.canales.includes(canal)}
                          disabled={guardando === pref.tipo}
                          onChange={(_, on) => void toggle(pref, canal, on)}
                        />
                      }
                      label={ETIQUETA_CANAL[canal] ?? canal}
                    />
                  ))}
                </FormGroup>
                {pref.origen === 'preferencia' || pref.bajaVoluntaria ? (
                  <Box>
                    <Button
                      size="small"
                      disabled={guardando === pref.tipo}
                      onClick={() => void restablecer(pref.tipo)}
                    >
                      Volver a la omisión
                    </Button>
                  </Box>
                ) : null}
              </Stack>
            </CardContent>
          </Card>
        ))}
      </Stack>
    </Pagina>
  );
}
