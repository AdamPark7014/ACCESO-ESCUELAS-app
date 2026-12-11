'use client';

import * as React from 'react';
import Link from 'next/link';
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
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import type { HijoPortalFamilia } from '@escuela/dominio';
import {
  Cargando,
  EstadoError,
  EstadoVacio,
  IconoModulo,
  Pagina,
  useAviso,
} from '../../../../components/ui';
import { useUsuario } from '../../../../components/sesion-guard';
import { portalFamilia, type AvisoDelPortal } from '../../../../lib/api';
import { haceCuanto } from '../../../../lib/formato';
import { aspectoDeAviso } from '../../_piezas/aspecto-aviso';
import { avisosDeAcceso, etiquetarAvisos } from '../../_piezas/avisos';
import { enlaceDeAviso } from './destino';

/**
 * La bandeja de avisos de la familia: lo que el colegio le ha mandado sobre
 * las entradas y salidas de sus hijos, una inasistencia, un cobro o un
 * permiso. Solo accesos (11-12-2026).
 *
 * Cada aviso dice de qué hijo habla (con tres hijos, «Entrada al plantel» tres
 * veces seguidas no distingue nada), lleva el icono del color de su módulo y
 * un botón que abre la pantalla donde se hace algo con él. Lo sin leer va
 * primero y de un vistazo se ve cuánto queda.
 *
 * La API todavía puede devolver avisos viejos de tareas, calificaciones o
 * comunicados de cuando existía el aula; aquí no se enseñan ni se cuentan.
 */

function TarjetaAviso({
  aviso,
  hijo,
  ocupado,
  onLeer,
}: {
  aviso: AvisoDelPortal;
  /** El nombre de pila del hijo del que habla, o `null` si es de toda la familia. */
  hijo: string | null;
  ocupado: boolean;
  onLeer: () => void;
}) {
  const aspecto = aspectoDeAviso(aviso.tipo);
  const sinLeer = !aviso.leidaEn;
  const enlace = enlaceDeAviso(aviso);
  // El colegio titula muchos avisos igual que su categoría («Entrada al plantel»): repetirla gasta una línea.
  const repiteTitulo = aviso.titulo.trim().toLowerCase() === aspecto.que.toLowerCase();

  return (
    <Card
      component="article"
      sx={{
        // Una barra a la izquierda distingue lo nuevo sin depender del color de fondo, que al sol no se ve.
        borderLeft: sinLeer ? '4px solid var(--ae-primario)' : '4px solid transparent',
        bgcolor: sinLeer ? 'var(--ae-superficie)' : 'var(--ae-superficie-hundida)',
      }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1.5} alignItems="flex-start">
            <IconoModulo modulo={aspecto.modulo} tamano={36}>
              {aspecto.icono}
            </IconoModulo>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              {/* `h2`: esta pantalla no usa `<Seccion>`, así que entre el `<h1>` y cada aviso no hay nada. */}
              <Typography variant="h6" component="h2" sx={{ overflowWrap: 'anywhere' }}>
                {aviso.titulo}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {hijo ? `${hijo} · ` : ''}
                {repiteTitulo ? '' : `${aspecto.que} · `}
                {haceCuanto(aviso.creadoEn)}
              </Typography>
            </Box>
          </Stack>

          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {aviso.cuerpo}
          </Typography>

          {(enlace || sinLeer) && (
            <Stack
              // Uno debajo del otro y del mismo ancho en el teléfono; en fila desde 600 px.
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
                  // `outlined`: son cuatro, cinco, diez tarjetas y un botón primario por pantalla es la regla.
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

export function BandejaDeAvisos() {
  const yo = useUsuario();
  const aviso = useAviso();
  const [lista, setLista] = React.useState<AvisoDelPortal[] | null>(null);
  const [hijos, setHijos] = React.useState<HijoPortalFamilia[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  const [filtro, setFiltro] = React.useState<'sin-leer' | 'todos'>('sin-leer');

  const tenantId = yo?.tenantId;

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      // Los hijos solo sirven para ponerle nombre a cada aviso: si no llegan, los avisos salen sin él.
      const [avisos, h] = await Promise.all([
        portalFamilia.avisos(tenantId) as Promise<AvisoDelPortal[]>,
        portalFamilia.hijos(tenantId).catch(() => [] as HijoPortalFamilia[]),
      ]);
      setLista(avisosDeAcceso(avisos));
      setHijos(h);
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const sinLeer = React.useMemo(() => (lista ?? []).filter((n) => !n.leidaEn), [lista]);
  const conHijo = React.useMemo(() => etiquetarAvisos(lista ?? [], hijos), [lista, hijos]);

  // Al entrar con todo leído, el filtro «sin leer» dejaría la pantalla vacía sin motivo: se cae a «todos» una vez.
  React.useEffect(() => {
    if (lista && sinLeer.length === 0) setFiltro('todos');
  }, [lista, sinLeer.length]);

  async function leer(id: string) {
    if (!tenantId) return;
    setOcupado(id);
    // Optimista: marcar leído no falla casi nunca y esperar medio segundo por un tic hace que se sienta rota.
    setLista((l) => (l ?? []).map((n) => (n.id === id ? { ...n, leidaEn: new Date().toISOString() } : n)));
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
      // No hay una ruta de «marcar todos»: se mandan uno a uno (100 avisos como máximo por respuesta).
      await Promise.all(ids.map((id) => portalFamilia.marcarAvisoLeido(tenantId, id)));
      aviso.exito(ids.length === 1 ? 'Aviso marcado como leído.' : `${ids.length} avisos marcados como leídos.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
      await cargar();
    }
  }

  const visibles = filtro === 'sin-leer' ? conHijo.filter((c) => !c.aviso.leidaEn) : conHijo;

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
          <Button component={Link} href="/familia/preferencias" variant="outlined">
            Cómo te avisamos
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
          icono={<NotificationsNoneOutlinedIcon />}
          titulo={filtro === 'sin-leer' ? 'No te queda nada por leer' : 'Aún no hay avisos'}
          descripcion={
            filtro === 'sin-leer'
              ? 'Lo nuevo aparecerá aquí.'
              : 'Te avisamos cuando tus hijos entren o salgan, y si hay algo por pagar.'
          }
          accion={
            filtro === 'sin-leer' ? (
              <Button variant="contained" onClick={() => setFiltro('todos')}>
                Ver todos los avisos
              </Button>
            ) : (
              <Button component={Link} href="/familia/preferencias" variant="outlined">
                Elegir cómo te avisamos
              </Button>
            )
          }
        />
      )}

      <Stack spacing={1.5}>
        {visibles.map(({ aviso: a, hijo }) => (
          <TarjetaAviso
            key={a.id}
            aviso={a}
            hijo={hijo}
            ocupado={ocupado === a.id || ocupado === 'todos'}
            onLeer={() => void leer(a.id)}
          />
        ))}
      </Stack>
    </Pagina>
  );
}
