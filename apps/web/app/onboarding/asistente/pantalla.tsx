'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Box, ButtonBase, Stack, Typography, alpha } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';

import { EstadoVacio, Pagina, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { asistente, type EstadoDelAsistente } from '../../../lib/api-asistente';
import { PASOS_DEL_ASISTENTE, TITULO_DEL_PASO, pasoDeLaUrl, type PasoDelAsistente } from './_piezas/asistente';
import { PasoEstructura } from './paso-estructura';
import { PasoMaterias } from './paso-materias';
import { PasoCarga } from './paso-carga';
import { PasoCobro } from './paso-cobro';
import { PasoImportar } from './paso-importar';

/* ══════════════════════════════════════════════════════════════════════════
   ASISTENTE DE ESTRUCTURA (alta sin código, bloque 2, 07-12-2026)

   Seis pasos en una pantalla: estructura, materias, personal, carga
   académica, cobro (bloque 4) y alumnos. Cada pestaña dice si su paso ya está hecho según el
   servidor (no según lo que se pulsó), igual que el alta de /onboarding.
   ══════════════════════════════════════════════════════════════════════════ */

function hecho(e: EstadoDelAsistente | null, p: PasoDelAsistente): boolean {
  if (!e) return false;
  switch (p) {
    case 'estructura':
      return e.grupos > 0;
    case 'materias':
      return e.materiasDeGrado > 0;
    case 'personal':
      return e.personal > 0;
    case 'carga':
      return e.carga.celdas > 0 && e.carga.conTitular >= e.carga.celdas;
    case 'cobro':
      return (e.cobro?.planesConPrecio ?? 0) > 0;
    case 'alumnos':
      return e.alumnos > 0;
  }
}

export function PantallaAsistente() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const router = useRouter();
  const params = useSearchParams();
  const tenantId = yo?.tenantId ?? null;
  const paso = pasoDeLaUrl(params.get('paso'));
  const [estado, setEstado] = React.useState<EstadoDelAsistente | null>(null);

  const medir = React.useCallback(async () => {
    if (!tenantId || !permisos.puedeGestionarProgramas) return;
    setEstado(await asistente.estado(tenantId).catch(() => null));
  }, [tenantId, permisos.puedeGestionarProgramas]);

  React.useEffect(() => {
    void medir();
  }, [medir]);

  const ir = (p: PasoDelAsistente) => router.replace(`/onboarding/asistente?paso=${p}`, { scroll: false });

  if (!permisos.puedeGestionarProgramas) {
    return (
      <Pagina titulo="Asistente de estructura">
        <EstadoVacio
          titulo="Este asistente es de administración y dirección"
          descripcion="Arma los grupos, el plan de materias y la carga académica del colegio. Pídele a la dirección que lo abra."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Asistente de estructura"
      descripcion="Grupos, materias, personal, carga académica, cobro y alumnos, en este orden y sin capturar uno por uno. Cada paso se puede volver a correr: lo que ya existe no se duplica."
      migas={[
        <Link key="alta" href="/onboarding" style={{ color: 'var(--ae-enlace)' }}>
          Alta del colegio
        </Link>,
        <Typography key="aqui" component="span" sx={{ fontSize: 'inherit' }}>
          Asistente
        </Typography>,
      ]}
    >
      {/* Los cinco pasos se acomodan en dos renglones en el teléfono: sin barra de desplazamiento escondida. */}
      <Box component="nav" aria-label="Pasos del asistente">
        <Stack
          direction="row"
          useFlexGap
          spacing={1}
          component="ol"
          sx={{ listStyle: 'none', m: 0, p: 0, flexWrap: 'wrap' }}
        >
          {PASOS_DEL_ASISTENTE.map((p, i) => {
            const activo = p === paso;
            const listo = hecho(estado, p);
            return (
              <li key={p}>
                <ButtonBase
                  onClick={() => ir(p)}
                  aria-current={activo ? 'step' : undefined}
                  sx={{
                    minHeight: { xs: 44, md: 36 },
                    '@media (pointer: coarse)': { minHeight: 44 },
                    px: 1.5,
                    gap: 1,
                    borderRadius: 'var(--ae-radio-pastilla, 999px)',
                    whiteSpace: 'nowrap',
                    fontSize: 'var(--ae-texto-sm)',
                    fontWeight: 600, // igual en todos: al cambiar de paso los vecinos no se recorren
                    // El paso en el que estás va tonal (no relleno): el único botón primario de la pantalla es la
                    // acción del paso («Crear N grupos», «Guardar…»).
                    color: activo || listo ? 'primary.main' : 'text.secondary',
                    bgcolor: (t) => (activo ? alpha(t.palette.primary.main, 0.12) : t.palette.background.paper),
                    boxShadow: (t) =>
                      `inset 0 0 0 ${activo ? 2 : 1}px ${activo || listo ? t.palette.primary.main : t.palette.divider}`,
                    transition: 'background-color 120ms ease',
                    '&:hover': {
                      bgcolor: (t) => (activo ? alpha(t.palette.primary.main, 0.18) : t.palette.action.hover),
                    },
                    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                  }}
                >
                  {listo ? (
                    <CheckIcon sx={{ fontSize: 16 }} aria-label="hecho" />
                  ) : (
                    <Box
                      component="span"
                      aria-hidden
                      // El mismo ancho que la palomita: al llegar el avance del servidor los pasos no se recorren.
                      sx={{ fontVariantNumeric: 'tabular-nums', width: 16, textAlign: 'center' }}
                    >
                      {i + 1}
                    </Box>
                  )}
                  {TITULO_DEL_PASO[p]}
                </ButtonBase>
              </li>
            );
          })}
        </Stack>
      </Box>

      {/* Campos y celdas con la letra del cuerpo del producto (14 px) con ratón; en táctil se quedan en 16. */}
      <Box
        sx={{
          // Los selectores y las celdas siempre a 14 px (un <div>, no hacen zoom en iOS); los campos de texto solo con
          // ratón, porque en táctil iOS acerca la pantalla a todo campo de menos de 16 px.
          '& .MuiSelect-select, & td': { fontSize: 'var(--ae-texto-sm)' },
          // Etiqueta y texto de los campos a 12 px del borde, como en el resto del producto (no 14 como trae MUI).
          '& .MuiOutlinedInput-input': { paddingLeft: '12px', paddingRight: '12px' },
          '& .MuiInputLabel-outlined': { transform: 'translate(12px, 16px) scale(1)' },
          '& .MuiInputLabel-outlined.MuiInputLabel-sizeSmall': { transform: 'translate(12px, 9px) scale(1)' },
          '& .MuiInputLabel-outlined.MuiInputLabel-shrink': { transform: 'translate(12px, -9px) scale(0.75)' },
          // Con el dedo, exactamente 44 px (el objetivo táctil), no 47: los renglones de la carga quedan en 44.
          '@media (pointer: coarse)': {
            '& .MuiSelect-select': { lineHeight: '20px', minHeight: '20px' },
          },
          '@media not (pointer: coarse)': {
            '& .MuiInputBase-root, & .MuiInputLabel-root:not(.MuiInputLabel-shrink)': {
              fontSize: 'var(--ae-texto-sm)',
            },
            // Controles chicos de 36 px con ratón, como el resto del producto en densidad media.
            '& .MuiInputBase-inputSizeSmall:not(textarea)': { paddingTop: '6px', paddingBottom: '6px', height: '24px' },
          },
        }}
      >
        {!tenantId ? null : paso === 'estructura' ? (
          <PasoEstructura tenantId={tenantId} alCambiar={medir} alSeguir={() => ir('materias')} />
        ) : paso === 'materias' ? (
          <PasoMaterias tenantId={tenantId} alCambiar={medir} alSeguir={() => ir('personal')} />
        ) : paso === 'personal' ? (
          permisos.puedeGestionarUsuarios ? (
            <PasoImportar tipo="personal" tenantId={tenantId} alCambiar={medir} alSeguir={() => ir('carga')} />
          ) : (
            <EstadoVacio
              titulo="Las cuentas del personal las crea la administración"
              descripcion="Pídele a la administración que suba la plantilla del personal; después podrás armar la carga académica."
            />
          )
        ) : paso === 'carga' ? (
          <PasoCarga tenantId={tenantId} alCambiar={medir} alSeguir={() => ir('cobro')} />
        ) : paso === 'cobro' ? (
          permisos.puedeAdministrarColegiaturas ? (
            <PasoCobro tenantId={tenantId} alCambiar={medir} alSeguir={() => ir('alumnos')} />
          ) : (
            <EstadoVacio
              titulo="El plan de cobro lo arma la administración o la dirección"
              descripcion="Pídeles que pongan la inscripción y las colegiaturas de cada nivel antes de cargar a los alumnos."
            />
          )
        ) : permisos.puedeGestionarAlumnos ? (
          <PasoImportar
            tipo="alumnos"
            tenantId={tenantId}
            alCambiar={medir}
            alSeguir={() => router.push('/onboarding')}
          />
        ) : (
          <EstadoVacio
            titulo="El padrón lo carga control escolar o la dirección"
            descripcion="Pídeles que suban la plantilla de alumnos y familias."
          />
        )}
      </Box>
    </Pagina>
  );
}
