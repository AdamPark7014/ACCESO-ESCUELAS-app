'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import LoginIcon from '@mui/icons-material/Login';
import LogoutIcon from '@mui/icons-material/Logout';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import ShieldOutlinedIcon from '@mui/icons-material/ShieldOutlined';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import GradeOutlinedIcon from '@mui/icons-material/GradeOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import SummarizeOutlinedIcon from '@mui/icons-material/SummarizeOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import ReportOutlinedIcon from '@mui/icons-material/ReportOutlined';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import Link from 'next/link';
import type { Notificacion, TipoNotificacion } from '@escuela/dominio';
import { portalFamilia } from '../../../lib/api';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  useAviso,
} from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { haceCuanto } from '../../../lib/formato';
import { enlaceDeAviso, esMensajeDelMaestro } from './_piezas/destino';

/**
 * Los avisos del colegio.
 *
 * Antes esta pantalla enseñaba una etiqueta con el texto `TAREA` o
 * `CONSENTIMIENTO` —el nombre del enum de Prisma, en mayúsculas— y la fecha
 * como `4/9/2026, 7:45:12`. Ahora el tipo se convierte en un icono y una frase,
 * y la fecha en «hace 10 min», que es lo que uno quiere saber de un aviso.
 *
 * Lo sin leer va primero y de un vistazo se ve cuánto queda: la insignia del
 * menú cuenta exactamente esto (`navegacion.tsx`, `useAvisosSinLeer`) y se
 * recalcula al navegar, así que las dos cifras no se pueden contradecir.
 */

const ASPECTO: Record<TipoNotificacion, { icono: React.ReactNode; que: string; color: string }> = {
  ENTRADA: {
    icono: <LoginIcon fontSize="inherit" />,
    que: 'Entrada al plantel',
    color: 'var(--ae-acceso-permitido)',
  },
  SALIDA: {
    icono: <LogoutIcon fontSize="inherit" />,
    que: 'Salida del plantel',
    color: 'var(--ae-acceso-permitido)',
  },
  TAREA: {
    icono: <AssignmentOutlinedIcon fontSize="inherit" />,
    que: 'Tarea',
    color: 'var(--ae-info)',
  },
  COBRO: {
    icono: <PaymentsOutlinedIcon fontSize="inherit" />,
    que: 'Pagos',
    color: 'var(--ae-aviso)',
  },
  CONSENTIMIENTO: {
    icono: <ShieldOutlinedIcon fontSize="inherit" />,
    que: 'Permisos y privacidad',
    color: 'var(--ae-primario-texto)',
  },
  CONDUCTA: {
    icono: <ReportOutlinedIcon fontSize="inherit" />,
    que: 'Reporte de la escuela',
    color: 'var(--ae-aviso)',
  },
  INASISTENCIA: {
    icono: <PersonOffOutlinedIcon fontSize="inherit" />,
    que: 'Inasistencia',
    color: 'var(--ae-acceso-denegado)',
  },
  CALIFICACION: {
    icono: <GradeOutlinedIcon fontSize="inherit" />,
    que: 'Calificación',
    color: 'var(--ae-info)',
  },
  BOLETA: {
    icono: <DescriptionOutlinedIcon fontSize="inherit" />,
    que: 'Boleta',
    color: 'var(--ae-primario-texto)',
  },
  REUNION: {
    icono: <EventOutlinedIcon fontSize="inherit" />,
    que: 'Reunión',
    color: 'var(--ae-aviso)',
  },
  DIGEST_SEMANAL: {
    icono: <SummarizeOutlinedIcon fontSize="inherit" />,
    que: 'Resumen semanal',
    color: 'var(--ae-primario-texto)',
  },
};

/**
 * El mensaje privado del maestro viaja con tipo TAREA (no hay tipo propio), pero
 * no es una tarea: su icono y su rótulo dicen lo que es.
 */
const ASPECTO_MENSAJE = {
  icono: <ChatBubbleOutlineIcon fontSize="inherit" />,
  que: 'Mensaje del maestro',
  color: 'var(--ae-info)',
};

function TarjetaAviso({
  aviso,
  ocupado,
  onLeer,
}: {
  aviso: Notificacion;
  ocupado: boolean;
  onLeer: () => void;
}) {
  const aspecto = esMensajeDelMaestro(aviso)
    ? ASPECTO_MENSAJE
    : (ASPECTO[aviso.tipo] ?? ASPECTO.CONSENTIMIENTO);
  const sinLeer = !aviso.leidaEn;
  // A-01: tarea, mensaje, calificación y boleta abren SU registro; el resto no lleva botón.
  const enlace = enlaceDeAviso(aviso);
  // El colegio titula muchos avisos igual que su categoría («Entrada al
  // plantel»), y repetirla debajo solo gasta una línea de un móvil.
  const repiteTitulo = aviso.titulo.trim().toLowerCase() === aspecto.que.toLowerCase();

  return (
    <Card
      component="article"
      sx={{
        // Una barra de color a la izquierda distingue lo nuevo sin depender
        // solo del color de fondo, que en un móvil al sol no se ve.
        borderLeft: sinLeer ? '4px solid var(--ae-primario)' : '4px solid transparent',
        bgcolor: sinLeer ? 'var(--ae-superficie)' : 'var(--ae-superficie-hundida)',
      }}
    >
      <CardContent>
        <Stack spacing={1.25}>
          <Stack direction="row" spacing={1.25} alignItems="flex-start">
            <Box
              aria-hidden
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                width: 36,
                height: 36,
                borderRadius: '50%',
                bgcolor: 'var(--ae-superficie-hundida)',
                color: aspecto.color,
                fontSize: 'var(--ae-texto-xl)',
              }}
            >
              {aspecto.icono}
            </Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              {/* `h2` y no `h3`: esta pantalla no usa `<Seccion>`, así que
                  entre el `<h1>` de `<Pagina>` y el título de cada aviso no hay
                  nada. Con `h3` quien navega por encabezados se saltaba un
                  nivel en toda la página. */}
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
                {aviso.titulo}
              </Typography>
              <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                {repiteTitulo ? '' : `${aspecto.que} · `}
                {haceCuanto(aviso.creadoEn)}
                {aviso.canal === 'WHATSAPP' && ' · también por WhatsApp'}
                {aviso.canal === 'SMS' && ' · también por mensaje'}
                {aviso.canal === 'CORREO' && ' · también por correo'}
              </Typography>
            </Box>
          </Stack>

          <Typography variant="body2" sx={{ color: 'var(--ae-texto)' }}>
            {aviso.cuerpo}
          </Typography>

          {(enlace || sinLeer) && (
            <Stack
              // En el teléfono uno debajo del otro y del mismo ancho (capataz `botones-apilados-desparejos`:
              // 164 y 146 px); desde 600 px, en fila.
              direction={{ xs: 'column', sm: 'row' }}
              spacing={0}
              sx={{
                gap: 1,
                alignItems: { xs: 'stretch', sm: 'flex-start' },
                '& > .MuiButton-root': { justifyContent: { xs: 'flex-start', sm: 'center' } },
              }}
            >
              {enlace && (
                <Button
                  component={Link}
                  href={enlace.href}
                  size="small"
                  // `outlined` y no `contained`: son cuatro, cinco, diez tarjetas, y un botón primario por
                  // pantalla es la regla (capataz `canon-primarios`).
                  variant="outlined"
                  endIcon={<ArrowForwardIcon />}
                  // Abrir el registro es leer el aviso: no se le pide a la familia que lo marque además.
                  onClick={() => {
                    if (sinLeer) onLeer();
                  }}
                >
                  {enlace.etiqueta}
                </Button>
              )}
              {sinLeer && (
                <Button size="small" variant="text" disabled={ocupado} onClick={onLeer}>
                  Marcar como leído
                </Button>
              )}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function AvisosDeFamiliaPage() {
  const yo = useUsuario();
  const aviso = useAviso();
  const [lista, setLista] = React.useState<Notificacion[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  const [filtro, setFiltro] = React.useState<'sin-leer' | 'todos'>('sin-leer');

  const tenantId = yo?.tenantId;

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      setLista(await portalFamilia.avisos(tenantId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const sinLeer = React.useMemo(() => (lista ?? []).filter((n) => !n.leidaEn), [lista]);

  // Al entrar con todo leído, el filtro «sin leer» dejaría la pantalla vacía
  // sin motivo. Se cae a «todos» una sola vez, cuando llegan los datos.
  React.useEffect(() => {
    if (lista && sinLeer.length === 0) setFiltro('todos');
  }, [lista, sinLeer.length]);

  async function leer(id: string) {
    if (!tenantId) return;
    setOcupado(id);
    // Optimista: marcar leído no falla casi nunca y esperar medio segundo por
    // un tic visual hace que la pantalla se sienta rota.
    setLista((l) =>
      (l ?? []).map((n) => (n.id === id ? { ...n, leidaEn: new Date().toISOString() } : n)),
    );
    try {
      await portalFamilia.marcarAvisoLeido(tenantId, id);
    } catch (e) {
      aviso.desdeError(e);
      await cargar();
    } finally {
      setOcupado(null);
    }
  }

  async function leerTodos() {
    if (!tenantId || sinLeer.length === 0) return;
    setOcupado('todos');
    const ids = sinLeer.map((n) => n.id);
    try {
      // No hay una ruta de «marcar todos»: se mandan uno a uno. Con 100 avisos
      // como máximo por respuesta, el lote nunca crece más de eso.
      await Promise.all(ids.map((id) => portalFamilia.marcarAvisoLeido(tenantId, id)));
      aviso.exito(ids.length === 1 ? 'Aviso marcado como leído.' : `${ids.length} avisos marcados como leídos.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
      await cargar();
    }
  }

  const visibles = filtro === 'sin-leer' ? sinLeer : (lista ?? []);

  return (
    <Pagina
      titulo="Mis avisos"
      descripcion={
        lista === null
          ? 'Lo que el colegio te ha mandado.'
          : sinLeer.length > 0
            ? `Tienes ${sinLeer.length} sin leer.`
            : 'Estás al día: no te queda ninguno sin leer.'
      }
      migas={
        <Link href="/familia" style={{ color: 'var(--ae-enlace)' }}>
          Mi familia
        </Link>
      }
      acciones={
        <Stack direction="row" spacing={1} flexWrap="wrap">
          <Button component={Link} href="/familia/preferencias" variant="text">
            Canales
          </Button>
          {sinLeer.length > 0 ? (
            <Button
              variant="outlined"
              startIcon={<DoneAllIcon />}
              disabled={ocupado === 'todos'}
              onClick={() => void leerTodos()}
            >
              Marcar todos
            </Button>
          ) : null}
        </Stack>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {lista === null && error == null && <Cargando etiqueta="Cargando tus avisos" />}

      {lista !== null && lista.length > 0 && (
        <ToggleButtonGroup
          size="small"
          exclusive
          value={filtro}
          onChange={(_, v) => v && setFiltro(v)}
          aria-label="Filtrar avisos"
        >
          <ToggleButton value="sin-leer">Sin leer ({sinLeer.length})</ToggleButton>
          <ToggleButton value="todos">Todos ({lista.length})</ToggleButton>
        </ToggleButtonGroup>
      )}

      {lista !== null && visibles.length === 0 && (
        <EstadoVacio
          icono={<NotificationsNoneIcon />}
          titulo={filtro === 'sin-leer' ? 'No te queda nada por leer' : 'Todavía no tienes avisos'}
          descripcion={
            filtro === 'sin-leer'
              ? 'Cuando el colegio mande algo nuevo aparecerá aquí y en el número rojo del menú.'
              : 'El colegio te avisará por aquí cuando tus hijos entren o salgan, cuando haya una tarea nueva o un pago pendiente.'
          }
          accion={
            filtro === 'sin-leer' ? (
              <Button variant="contained" onClick={() => setFiltro('todos')}>
                Ver todos los avisos
              </Button>
            ) : (
              <Button component={Link} href="/familia" variant="contained">
                Volver al inicio
              </Button>
            )
          }
        />
      )}

      <Stack spacing={1.5}>
        {visibles.map((n) => (
          <TarjetaAviso
            key={n.id}
            aviso={n}
            ocupado={ocupado === n.id || ocupado === 'todos'}
            onLeer={() => void leer(n.id)}
          />
        ))}
      </Stack>
    </Pagina>
  );
}
