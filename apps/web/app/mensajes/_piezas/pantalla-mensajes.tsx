'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Box, Button, Tab, Tabs } from '@mui/material';
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined';
import { Pagina, SoloLector, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { ComunicadosEnviados } from './comunicados-enviados';
import { ComunicadosRecibidos } from './comunicados-recibidos';
import { RUTA_REPORTADAS, armarHref, leerConsulta, pestanaActiva, type Pestana } from './consulta';
import { SinAcceso, useEsTelefono } from './comunes';
import { useConteoSinLeer } from './sin-leer';
import { PESTANAS, vistaDe } from './vistas';
import { VistaMensajes } from './vista-mensajes';

/**
 * `/mensajes`: la pestaña «Mensajes» (maestro y familia) y la pestaña «Comunicados» (lo que se recibe o lo que se
 * manda). Qué pestañas hay lo decide `vistaDe` con las capacidades del dominio; la API es la autoridad.
 */

function EtiquetaDePestana({ pestana, sinLeer }: { pestana: Pestana; sinLeer: number }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
      {PESTANAS[pestana]}
      {sinLeer > 0 && (
        <Box
          component="span"
          sx={{
            minWidth: 22,
            height: 22,
            px: 0.75,
            borderRadius: 'var(--ae-radio-pill)',
            bgcolor: 'var(--ae-primario)',
            color: 'var(--ae-primario-contraste)',
            fontSize: 'var(--ae-texto-xs)',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span aria-hidden>{sinLeer > 99 ? '99+' : sinLeer}</span>
          <SoloLector>{sinLeer === 1 ? ', 1 sin leer' : `, ${sinLeer} sin leer`}</SoloLector>
        </Box>
      )}
    </Box>
  );
}

export function PantallaMensajes() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const params = useSearchParams();
  const telefono = useEsTelefono();
  const consulta = React.useMemo(() => leerConsulta(params), [params]);
  const vista = React.useMemo(() => vistaDe(permisos), [permisos]);
  const tenantId = usuario?.tenantId ?? null;
  const sinLeer = useConteoSinLeer(permisos, tenantId);
  const pestana = pestanaActiva(consulta, vista.pestanas);

  if (!usuario) return null;

  if (pestana === null || !tenantId) {
    return (
      <Pagina titulo="Mensajes">
        <SinAcceso
          descripcion={
            permisos.esSuperAdmin
              ? 'El soporte de la plataforma no lee ni manda mensajes ni comunicados de un colegio.'
              : 'Tu cuenta no tiene mensajes ni comunicados en este colegio. Si crees que debería tenerlos, pídele a la dirección que revise tu acceso.'
          }
        />
      </Pagina>
    );
  }

  const soloComunicados = vista.pestanas.length === 1 && vista.pestanas[0] === 'comunicados';
  const titulo = soloComunicados ? 'Comunicados' : 'Mensajes';
  const descripcion = soloComunicados
    ? vista.mandaComunicados
      ? 'Los comunicados que mandas a familias y alumnos, y quién los ha leído.'
      : 'Lo que la escuela y tus maestros te hacen llegar.'
    : vista.mensajes === 'DOCENTE'
      ? 'Conversa con las familias de tus alumnos y manda comunicados a tus grupos.'
      : 'Conversa con los maestros de tus hijos y lee los comunicados del colegio.';

  return (
    <Pagina
      titulo={titulo}
      descripcion={descripcion}
      acciones={
        permisos.puedeRevisarConversacionReportada ? (
          <Button component={Link} href={RUTA_REPORTADAS} variant="outlined" startIcon={<FlagOutlinedIcon />}>
            Conversaciones reportadas
          </Button>
        ) : undefined
      }
    >
      {vista.pestanas.length > 1 && (
        <Tabs
          value={pestana}
          aria-label="Secciones de mensajes"
          variant="scrollable"
          scrollButtons={false}
          sx={{ borderBottom: '1px solid var(--ae-borde)', mt: -1, '& .MuiTab-root': { minHeight: 48, textTransform: 'none' } }}
        >
          {vista.pestanas.map((p) => (
            <Tab
              key={p}
              value={p}
              component={Link}
              href={armarHref({ pestana: p })}
              replace
              scroll={false}
              label={<EtiquetaDePestana pestana={p} sinLeer={p === 'mensajes' ? sinLeer.mensajes : sinLeer.comunicados} />}
            />
          ))}
        </Tabs>
      )}

      {pestana === 'mensajes' && vista.mensajes && (
        <VistaMensajes tenantId={tenantId} lado={vista.mensajes} consulta={consulta} telefono={telefono} />
      )}
      {pestana === 'comunicados' && vista.recibeComunicados && (
        <ComunicadosRecibidos tenantId={tenantId} comunicadoId={consulta.comunicadoId} telefono={telefono} />
      )}
      {pestana === 'comunicados' && !vista.recibeComunicados && vista.mandaComunicados && (
        <ComunicadosEnviados tenantId={tenantId} />
      )}
    </Pagina>
  );
}
