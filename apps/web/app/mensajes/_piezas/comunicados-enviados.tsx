'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, Button, Stack, Typography } from '@mui/material';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import AddIcon from '@mui/icons-material/Add';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { EstadoError, EstadoVacio, FilasEsqueleto } from '../../../components/ui';
import { fechaCorta } from '../../../lib/reloj';
import { comunicadosApi, type ComunicadoEnviado, type ListaDeEnviados } from '../../../lib/api-mensajes';
import {
  resumenDeConteos,
  resumenDeDestinos,
  segmentosDeAvance,
  textoDeAvance,
} from './comunicados';
import { RUTA_NUEVO_COMUNICADO, enlaceDeAcuses } from './consulta';

/**
 * La pestaña «Comunicados» de quien los manda (dirección, rectoría, maestros): lo que ya mandó, con cuánta gente lo
 * leyó y cuánta confirmó «Enterado», y el botón de «Nuevo comunicado».
 *
 * Cada tarjeta lleva a `/mensajes/comunicados/<id>`, donde se ve quién sí y quién no.
 */

/** La barra de avance: tres tramos (enterados, leídos, sin leer) que suman el 100 %; el color nunca va solo. */
export function BarraDeAvance({
  conteos,
  pideConfirmacion,
}: {
  conteos: ComunicadoEnviado['conteos'];
  pideConfirmacion: boolean;
}) {
  const seg = segmentosDeAvance(conteos);
  return (
    <Box
      role="img"
      aria-label={textoDeAvance(conteos, pideConfirmacion)}
      sx={{
        display: 'flex',
        height: 10,
        borderRadius: 'var(--ae-radio-pill)',
        overflow: 'hidden',
        bgcolor: 'var(--ae-superficie-hundida)',
        border: '1px solid var(--ae-borde)',
      }}
    >
      {seg.enterados > 0 && <Box sx={{ width: `${seg.enterados}%`, bgcolor: 'var(--ae-exito)' }} />}
      {seg.soloLeidos > 0 && <Box sx={{ width: `${seg.soloLeidos}%`, bgcolor: 'var(--ae-primario)' }} />}
    </Box>
  );
}

function TarjetaDeEnviado({ c }: { c: ComunicadoEnviado }) {
  const destinos = resumenDeDestinos(c.destinos);
  return (
    <Box
      component={Link}
      href={enlaceDeAcuses(c.id)}
      sx={{
        display: 'block',
        textDecoration: 'none',
        color: 'inherit',
        p: 2,
        minHeight: 44,
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-lg)',
        bgcolor: 'var(--ae-superficie)',
        '&:hover': { bgcolor: 'var(--ae-superficie-hundida)' },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center">
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="baseline">
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
              {c.titulo}
            </Typography>
            <Typography
              variant="caption"
              component="time"
              dateTime={c.creadoEn}
              className="ae-cifras"
              sx={{ flexShrink: 0, color: 'var(--ae-texto-tenue)' }}
            >
              {fechaCorta(c.creadoEn)}
            </Typography>
          </Stack>
          {destinos && (
            <Typography variant="caption" sx={{ display: 'block', color: 'var(--ae-texto-suave)', overflowWrap: 'anywhere' }}>
              Para: {destinos}
            </Typography>
          )}
          <Box sx={{ mt: 1.5 }}>
            <BarraDeAvance conteos={c.conteos} pideConfirmacion={c.pideConfirmacion} />
            <Typography variant="body2" className="ae-cifras" sx={{ mt: 0.75, color: 'var(--ae-texto-suave)' }}>
              {resumenDeConteos(c.conteos, c.pideConfirmacion)}
            </Typography>
          </Box>
        </Box>
        <ChevronRightIcon aria-hidden sx={{ color: 'var(--ae-texto-tenue)', flexShrink: 0 }} />
      </Stack>
    </Box>
  );
}

export function ComunicadosEnviados({ tenantId }: { tenantId: string }) {
  const [lista, setLista] = React.useState<ListaDeEnviados | null>(null);
  const [items, setItems] = React.useState<ComunicadoEnviado[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [cargandoMas, setCargandoMas] = React.useState(false);
  const [errorMas, setErrorMas] = React.useState<unknown>(null);

  const cargar = React.useCallback(async () => {
    setError(null);
    setLista(null);
    try {
      const r = await comunicadosApi.enviados(tenantId, 1);
      setLista(r);
      setItems(r.items);
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const verMas = async () => {
    if (!lista) return;
    setCargandoMas(true);
    setErrorMas(null);
    try {
      const r = await comunicadosApi.enviados(tenantId, lista.pagina + 1);
      setLista(r);
      setItems((actual) => [...actual, ...r.items.filter((n) => !actual.some((a) => a.id === n.id))]);
    } catch (e) {
      setErrorMas(e);
    } finally {
      setCargandoMas(false);
    }
  };

  const hayMas = lista !== null && items.length < lista.total;

  return (
    <Stack spacing={2} component="section" aria-label="Comunicados enviados">
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} useFlexGap flexWrap="wrap">
        <Box>
          <Typography variant="h4" component="h2">
            Enviados
          </Typography>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Lo que has mandado y cuánta gente ya lo leyó o confirmó.
          </Typography>
        </Box>
        <Button component={Link} href={RUTA_NUEVO_COMUNICADO} variant="contained" startIcon={<AddIcon />}>
          Nuevo comunicado
        </Button>
      </Stack>

      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {lista === null && error == null && <FilasEsqueleto n={3} alto={112} />}

      {lista !== null && items.length === 0 && (
        <EstadoVacio
          icono={<CampaignOutlinedIcon />}
          titulo="Aún no has mandado comunicados"
          descripcion="Un comunicado le llega a las familias y a los alumnos que elijas, con aviso en su celular. Podrás ver quién lo leyó y quién confirmó."
          accion={
            <Button component={Link} href={RUTA_NUEVO_COMUNICADO} variant="contained" startIcon={<AddIcon />}>
              Redactar el primero
            </Button>
          }
        />
      )}

      {items.map((c) => (
        <TarjetaDeEnviado key={c.id} c={c} />
      ))}

      {errorMas != null && <EstadoError error={errorMas} onReintentar={() => void verMas()} />}
      {hayMas && (
        <Box sx={{ textAlign: 'center' }}>
          <Button variant="outlined" onClick={() => void verMas()} disabled={cargandoMas}>
            {cargandoMas ? 'Cargando…' : 'Ver más enviados'}
          </Button>
        </Box>
      )}
    </Stack>
  );
}
