'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  LinearProgress,
  Pagination,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import MarkEmailUnreadOutlinedIcon from '@mui/icons-material/MarkEmailUnreadOutlined';
import PeopleOutlineIcon from '@mui/icons-material/PeopleOutline';
import { EstadoError, EstadoVacio, FilasEsqueleto, Iniciales, Pagina, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { fechaYHora } from '../../../lib/reloj';
import {
  comunicadosApi,
  type AcusesDeComunicado,
  type ConteoDeAcuses,
  type DestinatarioDeAcuse,
} from '../../../lib/api-mensajes';
import { CuerpoDeComunicado } from './comunicado-cuerpo';
import { BarraDeAvance } from './comunicados-enviados';
import {
  etiquetaDeAcuse,
  opcionesDeFiltro,
  resumenDeDestinos,
  textoDeAvance,
  totalDePaginas,
  type FiltroDeAcuse,
} from './comunicados';
import { armarHref } from './consulta';
import { SinAcceso } from './comunes';

/**
 * El detalle de un comunicado que mandé: cuántos lo leyeron y cuántos confirmaron, y la lista de destinatarios con
 * su estado. Se filtra por «Sin leer», «Falta el enterado» y «Enterado», y se pagina de 50 en 50.
 */

function Cifra({ etiqueta, valor, ayuda }: { etiqueta: string; valor: number; ayuda?: string }) {
  return (
    <Box
      sx={{
        p: 2,
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-md)',
        bgcolor: 'var(--ae-superficie)',
        minWidth: 0,
      }}
    >
      <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)', display: 'block' }}>
        {etiqueta}
      </Typography>
      <Typography variant="h3" component="p" className="ae-cifras">
        {valor}
      </Typography>
      {ayuda && (
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
          {ayuda}
        </Typography>
      )}
    </Box>
  );
}

function EstadoDeDestinatario({ d, pide }: { d: DestinatarioDeAcuse; pide: boolean }) {
  const etiqueta = etiquetaDeAcuse(d.estado, pide);
  const fecha = d.enteradoEn ?? d.leidoEn;
  const Icono =
    d.estado === 'ENTERADO' ? CheckCircleOutlineIcon : d.estado === 'LEIDO' ? DoneAllIcon : MarkEmailUnreadOutlinedIcon;
  const color =
    d.estado === 'ENTERADO' ? 'var(--ae-exito)' : d.estado === 'LEIDO' ? (pide ? 'var(--ae-aviso)' : 'var(--ae-primario)') : 'var(--ae-texto-tenue)';
  return (
    <Stack spacing={0.25} alignItems={{ xs: 'flex-start', sm: 'flex-end' }}>
      <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
        <Icono aria-hidden sx={{ fontSize: 18, color }} />
        <Typography variant="body2" component="span" sx={{ fontWeight: 600 }}>
          {etiqueta}
        </Typography>
      </Box>
      {fecha && (
        <Typography variant="caption" className="ae-cifras" sx={{ color: 'var(--ae-texto-suave)' }}>
          {fechaYHora(fecha)}
        </Typography>
      )}
    </Stack>
  );
}

export function PantallaDeAcuses({ comunicadoId }: { comunicadoId: string }) {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const tenantId = usuario?.tenantId ?? null;

  const [datos, setDatos] = React.useState<AcusesDeComunicado | null>(null);
  const [conteos, setConteos] = React.useState<ConteoDeAcuses | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(false);
  const [filtro, setFiltro] = React.useState<FiltroDeAcuse>('TODOS');
  const [pagina, setPagina] = React.useState(1);
  const listaRef = React.useRef<HTMLDivElement | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    setError(null);
    try {
      const r = await comunicadosApi.acuses(tenantId, comunicadoId, {
        estado: filtro === 'TODOS' ? undefined : filtro,
        pagina,
      });
      setDatos(r);
      setConteos(r.conteos);
    } catch (e) {
      setError(e);
    } finally {
      setCargando(false);
    }
  }, [tenantId, comunicadoId, filtro, pagina]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const migas = (
    <Link href={armarHref({ pestana: 'comunicados' })} style={{ color: 'var(--ae-enlace)' }}>
      Comunicados
    </Link>
  );

  if (!usuario) return null;
  if (!permisos.puedeEnviarComunicados || !tenantId) {
    return (
      <Pagina titulo="Comunicado enviado" migas={migas}>
        <SinAcceso
          descripcion="Solo quien manda comunicados (dirección, rectoría y maestros) ve quién los leyó."
          volver={{ href: armarHref(), etiqueta: 'Ir a Mensajes' }}
        />
      </Pagina>
    );
  }

  const c = datos?.comunicado ?? null;
  const pide = c?.pideConfirmacion ?? false;
  const opciones = conteos ? opcionesDeFiltro(conteos, pide) : [];
  const paginas = datos ? totalDePaginas(datos.destinatarios.total, datos.destinatarios.porPagina) : 1;

  return (
    <Pagina
      titulo={c?.titulo ?? 'Comunicado enviado'}
      descripcion={c ? `${fechaYHora(c.creadoEn)}${c.destinos.length ? ` · Para: ${resumenDeDestinos(c.destinos, 3)}` : ''}` : undefined}
      migas={migas}
      acciones={
        <Button component={Link} href={armarHref({ pestana: 'comunicados' })} variant="outlined">
          Volver a los enviados
        </Button>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {datos === null && error == null && <FilasEsqueleto n={5} alto={72} />}

      {datos && conteos && (
        <>
          <Stack spacing={1.5} component="section" aria-label="Avance">
            <Box
              sx={{
                display: 'grid',
                gap: 1.5,
                gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: `repeat(${pide ? 4 : 3}, minmax(0, 1fr))` },
              }}
            >
              <Cifra etiqueta="Destinatarios" valor={conteos.total} />
              <Cifra etiqueta="Lo leyeron" valor={conteos.leidos} />
              {pide && <Cifra etiqueta="Enterados" valor={conteos.enterados} ayuda={`${conteos.pendientesDeConfirmar} sin confirmar`} />}
              <Cifra etiqueta="Sin leer" valor={conteos.sinLeer} />
            </Box>
            <BarraDeAvance conteos={conteos} pideConfirmacion={pide} />
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              {textoDeAvance(conteos, pide)}
            </Typography>
          </Stack>

          <Stack spacing={1.5} component="section" aria-label="Destinatarios" ref={listaRef}>
            <Typography variant="h4" component="h2">
              Destinatarios
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label="Filtrar por estado">
              {opciones.map((o) => (
                <Chip
                  key={o.valor}
                  label={`${o.etiqueta} · ${o.cuantos}`}
                  clickable
                  onClick={() => {
                    setFiltro(o.valor);
                    setPagina(1);
                  }}
                  aria-pressed={filtro === o.valor}
                  color={filtro === o.valor ? 'primary' : 'default'}
                  variant={filtro === o.valor ? 'filled' : 'outlined'}
                  sx={{ minHeight: 44, borderRadius: 'var(--ae-radio-pill)', px: 0.5 }}
                />
              ))}
            </Stack>

            {cargando && <LinearProgress aria-label="Actualizando la lista" />}

            {datos.destinatarios.items.length === 0 && !cargando && (
              <EstadoVacio
                icono={<PeopleOutlineIcon />}
                titulo={filtro === 'TODOS' ? 'Este comunicado no tiene destinatarios' : 'Nadie en este estado'}
                descripcion={
                  filtro === 'TODOS'
                    ? 'Los destinos que se eligieron no tenían familias ni alumnos con cuenta cuando se mandó.'
                    : 'Ningún destinatario está en este estado ahora mismo.'
                }
                accion={
                  filtro !== 'TODOS' ? (
                    <Button variant="outlined" onClick={() => setFiltro('TODOS')}>
                      Ver todos
                    </Button>
                  ) : undefined
                }
              />
            )}

            {datos.destinatarios.items.length > 0 && (
              <Stack
                component="ul"
                sx={{
                  m: 0,
                  p: 0,
                  listStyle: 'none',
                  border: '1px solid var(--ae-borde)',
                  borderRadius: 'var(--ae-radio-lg)',
                  bgcolor: 'var(--ae-superficie)',
                  overflow: 'hidden',
                  opacity: cargando ? 0.6 : 1,
                }}
              >
                {datos.destinatarios.items.map((d) => (
                  <Stack
                    key={`${d.tipo}-${d.id}`}
                    component="li"
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={{ xs: 1, sm: 2 }}
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    justifyContent="space-between"
                    sx={{ px: 2, py: 1.5, minHeight: 64, '&:not(:last-child)': { borderBottom: '1px solid var(--ae-borde)' } }}
                  >
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                      <Iniciales nombre={d.nombre} tamano={40} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" component="span" sx={{ display: 'block', fontWeight: 600, overflowWrap: 'anywhere' }}>
                          {d.nombre}
                        </Typography>
                        {d.detalle && (
                          <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
                            {d.detalle}
                          </Typography>
                        )}
                      </Box>
                    </Stack>
                    <EstadoDeDestinatario d={d} pide={pide} />
                  </Stack>
                ))}
              </Stack>
            )}

            {paginas > 1 && (
              <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1 }}>
                <Pagination
                  count={paginas}
                  page={pagina}
                  onChange={(_, p) => {
                    setPagina(p);
                    listaRef.current?.scrollIntoView({ block: 'start' });
                  }}
                  color="primary"
                  shape="rounded"
                  aria-label="Páginas de destinatarios"
                />
              </Box>
            )}
          </Stack>

          {c && (
            <Accordion disableGutters sx={{ border: '1px solid var(--ae-borde)', borderRadius: 'var(--ae-radio-lg)', '&::before': { display: 'none' } }}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />} aria-controls="texto-del-comunicado" id="texto-del-comunicado-cabecera" sx={{ minHeight: 56 }}>
                <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
                  Lo que se mandó
                </Typography>
              </AccordionSummary>
              <AccordionDetails id="texto-del-comunicado">
                <CuerpoDeComunicado tenantId={tenantId} comunicado={c} sinTitulo />
              </AccordionDetails>
            </Accordion>
          )}
        </>
      )}
    </Pagina>
  );
}
