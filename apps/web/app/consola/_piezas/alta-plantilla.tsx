'use client';

/**
 * Alta sin código, bloque 1 (propuesta aprobada por Adam, 07-12-2026; boceto 1 «Consola»).
 *
 * Dentro del diálogo de alta: el tipo de institución en tarjetas, los niveles con grados y grupos por grado, y
 * un recuadro «Se va a crear» que alimenta la vista previa del servidor (no se calcula aquí: la regla vive en
 * la API, y la web enseña lo que la API va a crear).
 */
import * as React from 'react';
import { Alert, Box, ButtonBase, Checkbox, Stack, TextField, Typography, alpha } from '@mui/material';
import {
  LIMITES_PLANTILLA,
  ORGANIZACION_POR_NIVEL,
  PLANTILLAS,
  TIPOS_INSTITUCION,
  UNIDADES_POR_NIVEL,
  type NivelEscolar,
  type TipoInstitucion,
} from '@escuela/dominio';

import { consola, mensajeDeError, type AltaEscuelaConsola, type VistaPreviaAlta } from '../../../lib/api';

const DESCRIPCION: Record<TipoInstitucion, string> = {
  PREESCOLAR_PRIMARIA: 'Grupo fijo, ciclo anual, una titular por grupo',
  SECUNDARIA: 'Grupo fijo, un maestro por materia',
  PREPA_SEMESTRAL: 'Grupo fijo por semestre, plan de bachillerato',
  UNIVERSIDAD: 'Oferta por periodo, el alumno elige sección',
  MIXTA: 'Varios niveles bajo una dirección o rectoría',
};

const NIVELES: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'];
const NOMBRE_NIVEL: Record<NivelEscolar, string> = {
  PREESCOLAR: 'Preescolar',
  PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria',
  PREPARATORIA: 'Preparatoria',
  UNIVERSIDAD: 'Universidad',
};
const ORGANIZACION: Record<string, string> = {
  GRUPO_FIJO: 'Grupo fijo',
  OFERTA_LIBRE: 'Oferta libre',
};
const PERIODO: Record<string, string> = {
  ANUAL: 'anual',
  SEMESTRAL: 'semestral',
  CUATRIMESTRAL: 'cuatrimestral',
};

export interface NivelEnFormulario {
  marcado: boolean;
  grados: string;
  gruposPorGrado: string;
  cupo: string;
}

export interface PlantillaEnFormulario {
  tipo: TipoInstitucion;
  niveles: Record<NivelEscolar, NivelEnFormulario>;
  alumnosContratados: string;
  cct: string;
  ceNombre: string;
  ceEmail: string;
}

const nivelInicial = (n: NivelEscolar, marcado: boolean): NivelEnFormulario => ({
  marcado,
  grados: String(ORGANIZACION_POR_NIVEL[n].grados),
  gruposPorGrado: '1',
  cupo: '',
});

export function plantillaInicial(tipo: TipoInstitucion = 'PREESCOLAR_PRIMARIA'): PlantillaEnFormulario {
  const pordefecto = PLANTILLAS[tipo].nivelesPorDefecto;
  return {
    tipo,
    niveles: Object.fromEntries(NIVELES.map((n) => [n, nivelInicial(n, pordefecto.includes(n))])) as Record<
      NivelEscolar,
      NivelEnFormulario
    >,
    alumnosContratados: '',
    cct: '',
    ceNombre: '',
    ceEmail: '',
  };
}

/** Número entero del campo, o `undefined` si está vacío (el servidor decide el valor por omisión). */
const entero = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v));

/** Lo que el formulario manda a la API (alta y vista previa). */
export function cuerpoDePlantilla(p: PlantillaEnFormulario): Partial<AltaEscuelaConsola> {
  const permitidos = PLANTILLAS[p.tipo].nivelesPermitidos;
  return {
    plantilla: p.tipo,
    niveles: permitidos
      .filter((n) => p.niveles[n].marcado)
      .map((n) => ({
        nivel: n,
        grados: entero(p.niveles[n].grados),
        ...(n === 'UNIVERSIDAD' ? {} : { gruposPorGrado: entero(p.niveles[n].gruposPorGrado) }),
        cupo: entero(p.niveles[n].cupo) ?? null,
      })),
    alumnosContratados: entero(p.alumnosContratados) ?? null,
    cct: p.cct.trim() || null,
    controlEscolar:
      p.ceNombre.trim() || p.ceEmail.trim() ? { nombre: p.ceNombre.trim(), email: p.ceEmail.trim() } : null,
  };
}

/** ¿Falta algo que el usuario tenga que poner antes de dar de alta? */
export function faltaEnPlantilla(p: PlantillaEnFormulario): string | null {
  const permitidos = PLANTILLAS[p.tipo].nivelesPermitidos;
  if (!permitidos.some((n) => p.niveles[n].marcado)) return 'Marca al menos un nivel.';
  return null;
}

export function SeccionPlantilla({
  valor,
  onCambio,
  resumen,
}: {
  valor: PlantillaEnFormulario;
  onCambio: (p: PlantillaEnFormulario) => void;
  /** «Se va a crear», junto a los niveles como en el boceto (debajo en el teléfono). */
  resumen?: React.ReactNode;
}) {
  const permitidos = PLANTILLAS[valor.tipo].nivelesPermitidos;
  const elegir = (tipo: TipoInstitucion) => {
    const base = plantillaInicial(tipo);
    onCambio({ ...valor, tipo, niveles: base.niveles });
  };
  const nivel = (n: NivelEscolar, cambio: Partial<NivelEnFormulario>) =>
    onCambio({
      ...valor,
      niveles: { ...valor.niveles, [n]: { ...valor.niveles[n], ...cambio } },
    });

  return (
    <Stack spacing={2}>
      <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
        Tipo de institución
      </Typography>
      <Box
        role="radiogroup"
        aria-label="Tipo de institución"
        sx={{
          display: 'grid',
          gap: 2, // el mismo canal que los campos de abajo: las dos columnas empiezan en la misma x
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'repeat(2, minmax(0, 1fr))',
            md: 'repeat(5, minmax(0, 1fr))',
          },
          '& > :last-child': { gridColumn: { sm: '1 / -1', md: 'auto' } },
        }}
      >
        {TIPOS_INSTITUCION.map((t) => {
          const sel = t === valor.tipo;
          return (
            <ButtonBase
              key={t}
              role="radio"
              aria-checked={sel}
              onClick={() => elegir(t)}
              sx={{
                // Contenido anclado arriba: los títulos de las cinco tarjetas quedan en la misma línea.
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                justifyContent: 'flex-start',
                textAlign: 'left',
                p: 1.5,
                borderRadius: 1, // el mismo radio que los campos del formulario
                // El borde es un anillo por dentro (no ocupa lugar): así el texto de la tarjeta empieza en la misma columna
                // que las etiquetas y el texto de los campos, elegida o no (capataz, 07-12-2026: «bordes casi alineados»).
                border: 0,
                boxShadow: (t) =>
                  sel ? `inset 0 0 0 2px ${t.palette.primary.main}` : `inset 0 0 0 1px ${t.palette.divider}`,
                bgcolor: (t) => (sel ? alpha(t.palette.primary.main, 0.06) : t.palette.background.paper),
                minHeight: 48,
                '&:focus-visible': {
                  outline: '2px solid',
                  outlineColor: 'primary.main',
                  outlineOffset: 2,
                },
              }}
            >
              <Typography variant="subtitle2" component="span" sx={{ display: 'block' }}>
                {PLANTILLAS[t].nombre}
              </Typography>
              <Typography variant="body2" color="text.secondary" component="span" sx={{ display: 'block', mt: 0.5 }}>
                {DESCRIPCION[t]}
              </Typography>
            </ButtonBase>
          );
        })}
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 2.5,
          alignItems: 'start',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: 'minmax(0, 1.5fr) minmax(0, 1fr)',
          },
        }}
      >
        <Stack spacing={2}>
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
            Niveles
          </Typography>
          <Stack divider={<Box sx={{ borderTop: 1, borderColor: 'divider' }} />}>
            {permitidos.map((n) => {
              const v = valor.niveles[n];
              const org = ORGANIZACION_POR_NIVEL[n];
              const universidad = n === 'UNIVERSIDAD';
              const max = universidad ? LIMITES_PLANTILLA.semestresUniversidadMax : UNIDADES_POR_NIVEL[n].max;
              return (
                <Stack
                  key={n}
                  direction="row"
                  useFlexGap
                  flexWrap="wrap"
                  spacing={1}
                  alignItems="center"
                  sx={{ py: 1 }}
                >
                  <Stack direction="row" alignItems="center" sx={{ width: { xs: '100%', sm: 208 } }}>
                    <Checkbox
                      checked={v.marcado}
                      onChange={(e) => nivel(n, { marcado: e.target.checked })}
                      inputProps={{
                        'aria-label': `Incluir ${NOMBRE_NIVEL[n]}`,
                      }}
                    />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="subtitle2" component="span" sx={{ display: 'block' }}>
                        {NOMBRE_NIVEL[n]}
                      </Typography>
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        component="span"
                        sx={{ display: 'block', whiteSpace: 'nowrap' }}
                      >
                        {`${ORGANIZACION[org.organizacion]} · ${PERIODO[org.periodicidad]}`}
                      </Typography>
                    </Box>
                  </Stack>
                  {v.marcado && (
                    <>
                      <TextField
                        label={universidad ? 'Semestres' : n === 'PREPARATORIA' ? 'Semestres' : 'Grados'}
                        type="number"
                        size="small"
                        value={v.grados}
                        onChange={(e) => nivel(n, { grados: e.target.value })}
                        inputProps={{ min: 1, max, step: 1 }}
                        sx={{ width: { xs: 'calc(50% - 6px)', sm: 84 } }}
                      />
                      {!universidad && (
                        <>
                          <TextField
                            label="Grupos por grado"
                            type="number"
                            size="small"
                            value={v.gruposPorGrado}
                            onChange={(e) => nivel(n, { gruposPorGrado: e.target.value })}
                            inputProps={{
                              min: 1,
                              max: LIMITES_PLANTILLA.gruposPorGradoMax,
                              step: 1,
                            }}
                            sx={{ width: { xs: 'calc(50% - 6px)', sm: 132 } }}
                          />
                          <TextField
                            label="Cupo"
                            type="number"
                            size="small"
                            value={v.cupo}
                            onChange={(e) => nivel(n, { cupo: e.target.value })}
                            placeholder="Sin tope"
                            inputProps={{
                              min: 1,
                              max: LIMITES_PLANTILLA.cupoMax,
                              step: 1,
                            }}
                            sx={{ width: { xs: 'calc(50% - 6px)', sm: 84 } }}
                          />
                        </>
                      )}
                    </>
                  )}
                </Stack>
              );
            })}
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Alumnos contratados"
              autoComplete="off"
              type="number"
              value={valor.alumnosContratados}
              onChange={(e) => onCambio({ ...valor, alumnosContratados: e.target.value })}
              inputProps={{ min: 1, step: 1 }}
              fullWidth
            />
            <TextField
              label="CCT o RVOE"
              autoComplete="off"
              value={valor.cct}
              onChange={(e) => onCambio({ ...valor, cct: e.target.value })}
              helperText="Por ejemplo 21PPR0123X. Opcional."
              fullWidth
            />
          </Stack>
        </Stack>
        {resumen && <Box sx={{ position: { md: 'sticky' }, top: { md: 0 } }}>{resumen}</Box>}
      </Box>

      <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
        Control escolar (opcional)
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          label="Nombre de control escolar"
          autoComplete="name"
          value={valor.ceNombre}
          onChange={(e) => onCambio({ ...valor, ceNombre: e.target.value })}
          fullWidth
        />
        <TextField
          label="Correo de control escolar"
          autoComplete="email"
          type="email"
          value={valor.ceEmail}
          onChange={(e) => onCambio({ ...valor, ceEmail: e.target.value })}
          fullWidth
        />
      </Stack>
    </Stack>
  );
}

/** Para la vista previa: la cuenta de control escolar cuenta solo cuando ya trae nombre y correo (mientras se escribe no es error). */
export function cuerpoDeVistaPrevia(p: PlantillaEnFormulario): Partial<AltaEscuelaConsola> {
  const c = cuerpoDePlantilla(p);
  return p.ceNombre.trim() && p.ceEmail.trim() ? c : { ...c, controlEscolar: null };
}

/** «Se va a crear»: lo que la API dice que crearía con estos datos, pedido a los 350 ms de dejar de escribir. */
export function SeVaACrear({ cuerpo, cicloNombre }: { cuerpo: Partial<AltaEscuelaConsola>; cicloNombre: string }) {
  const [vista, setVista] = React.useState<VistaPreviaAlta | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const clave = JSON.stringify(cuerpo);

  React.useEffect(() => {
    let vigente = true;
    setCargando(true);
    const t = setTimeout(() => {
      consola
        .vistaPrevia(JSON.parse(clave) as Partial<AltaEscuelaConsola>)
        .then((v) => {
          if (!vigente) return;
          setVista(v);
          setError(null);
        })
        .catch((e: unknown) => {
          if (vigente) setError(mensajeDeError(e));
        })
        .finally(() => {
          if (vigente) setCargando(false);
        });
    }, 350);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [clave]);

  const c = vista?.conteos;
  const grados = vista?.niveles.reduce((s, n) => s + n.grados, 0) ?? 0;
  const conGrupos = vista?.niveles.filter((n) => n.gruposPorGrado > 0) ?? [];
  const letras = conGrupos.length ? Math.max(...conGrupos.map((n) => n.gruposPorGrado)) : 0;
  const universidad = vista?.niveles.some((n) => n.organizacion === 'OFERTA_LIBRE');

  return (
    <Box
      aria-live="polite"
      aria-busy={cargando}
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: 3,
        p: 2,
        bgcolor: 'background.paper',
      }}
    >
      <Typography variant="subtitle2" component="h4" sx={{ mb: 1 }}>
        Se va a crear
      </Typography>
      {error ? (
        <Alert severity="warning">{error}</Alert>
      ) : !vista ? (
        <Typography variant="body2" color="text.secondary">
          Calculando…
        </Typography>
      ) : (
        <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2', '& li': { my: 0.5 } }}>
          <li>La escuela y su ciclo {cicloNombre.trim() || 'vigente'}</li>
          {c!.niveles > 0 && (
            <li>
              {c!.niveles} {c!.niveles === 1 ? 'nivel' : 'niveles'} con {grados} {grados === 1 ? 'grado' : 'grados'}
              {c!.grupos > 0
                ? ` y ${c!.grupos} ${c!.grupos === 1 ? 'grupo' : 'grupos'}${letras === 2 ? ' (A y B)' : letras > 2 ? ` (A a la ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[letras - 1]})` : ''}`
                : ''}
            </li>
          )}
          {c!.materias > 0 && <li>{c!.materias} materias del plan SEP 2022 por grado (se pueden apagar después)</li>}
          {universidad && <li>Universidad en oferta libre semestral: las secciones se arman cada periodo</li>}
          <li>
            {c!.cuentas} {c!.cuentas === 1 ? 'cuenta' : 'cuentas'} con invitación:{' '}
            {c!.cuentas > 1 ? 'administración y control escolar' : 'administración'}
          </li>
        </Box>
      )}
      <Typography variant="body2" color="text.secondary" component="p" sx={{ mt: 1.5, mb: 0 }}>
        Los maestros, alumnos y horarios los captura la escuela en QuillSlate.
      </Typography>
    </Box>
  );
}
