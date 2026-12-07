'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import RemoveIcon from '@mui/icons-material/RemoveRounded';
import HistoryIcon from '@mui/icons-material/HistoryRounded';
import DeleteIcon from '@mui/icons-material/DeleteOutlineRounded';
import type { NivelEscolar } from '@escuela/dominio';

import { Cargando, useAviso, useConfirmar } from '../../../components/ui';
import { asistente, type VistaPreviaEstructura } from '../../../lib/api-asistente';
import {
  LETRAS_MAX,
  NOMBRE_NIVEL,
  ORDEN_NIVEL,
  agregarNivel,
  ajustarFila,
  etiquetaDeGrado,
  letrasHasta,
  nivelesDeTabla,
  quitarNivel,
  tablaDeNiveles,
  totalesDeTabla,
  type TablaDeEstructura,
} from './_piezas/asistente';

/** Grado · grupos · cupo. Fijas, para que los niveles queden alineados uno debajo del otro. */
const COLUMNAS_DE_GRADO = {
  xs: '40px minmax(0, 1fr) 104px',
  sm: '96px minmax(0, 1fr) 120px',
  md: '96px minmax(240px, 420px) 120px',
};

/** − y +: botones con borde (no glifos sueltos), 32 px con ratón y 44 al tacto. */
const BOTON_DE_PASO = {
  width: { xs: 44, md: 32 },
  height: { xs: 44, md: 32 },
  '@media (pointer: coarse)': { width: 44, height: 44 },
  border: 1,
  borderColor: 'divider',
  color: 'primary.main',
  borderRadius: 'var(--ae-radio-md, 8px)',
} as const;

const TURNOS = ['Matutino', 'Vespertino', 'Mixto', 'Nocturno'];
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-MX')} ${n === 1 ? uno : varios}`;

/** Paso 1: la tabla por nivel (un renglón por grado) y los grupos en lote. */
export function PasoEstructura({
  tenantId,
  alCambiar,
  alSeguir,
}: {
  tenantId: string;
  alCambiar: () => void;
  alSeguir: () => void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [tabla, setTabla] = React.useState<TablaDeEstructura | null>(null);
  const [ciclo, setCiclo] = React.useState<string>('');
  const [vista, setVista] = React.useState<VistaPreviaEstructura | null>(null);
  const [errorVista, setErrorVista] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState(false);

  const cargar = React.useCallback(async () => {
    try {
      const r = await asistente.estructura(tenantId);
      setCiclo(r.ciclo);
      setTabla(tablaDeNiveles(r.niveles));
    } catch (e) {
      aviso.desdeError(e);
      setTabla({ filas: [], turnos: {} });
    }
  }, [tenantId, aviso]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  // La vista previa es del servidor: dice cuántos grupos son nuevos y cuántos ya existen.
  React.useEffect(() => {
    if (!tabla) return;
    const niveles = nivelesDeTabla(tabla);
    if (!niveles.length) {
      setVista(null);
      return;
    }
    const t = setTimeout(() => {
      asistente
        .vistaPrevia(tenantId, niveles)
        .then((v) => {
          setVista(v);
          setErrorVista(null);
        })
        .catch((e: Error) => setErrorVista(e.message));
    }, 350);
    return () => clearTimeout(t);
  }, [tabla, tenantId]);

  if (!tabla) return <Cargando etiqueta="Leyendo la estructura del colegio…" alto={240} />;

  const niveles = ORDEN_NIVEL.filter((n) => tabla.filas.some((f) => f.nivel === n));
  const faltan = ORDEN_NIVEL.filter((n) => !niveles.includes(n) && n !== 'UNIVERSIDAD');
  const totales = totalesDeTabla(tabla);

  const copiarAnterior = async () => {
    setOcupado(true);
    try {
      const r = await asistente.estructuraAnterior(tenantId);
      if (!r.ciclo || !r.niveles.length) {
        aviso.info('No hay un ciclo anterior con grupos para copiar.');
        return;
      }
      setTabla(tablaDeNiveles(r.niveles));
      aviso.exito(`Se copió la tabla de ${r.ciclo}. Revísala y crea los grupos.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const crear = async () => {
    if (!vista) return;
    const { confirmado } = await confirmar({
      titulo: `¿Crear ${plural(vista.nuevos, 'grupo', 'grupos')} en ${vista.ciclo.nombre}?`,
      descripcion:
        vista.existentes > 0
          ? `Los ${vista.existentes} que ya existen se quedan como están, con sus alumnos.`
          : 'Después podrás archivar un grupo que no uses.',
      textoConfirmar: `Crear ${plural(vista.nuevos, 'grupo', 'grupos')}`,
    });
    if (!confirmado) return;
    setOcupado(true);
    try {
      const r = await asistente.crearEstructura(tenantId, nivelesDeTabla(tabla));
      aviso.exito(`${plural(r.creados, 'grupo creado', 'grupos creados')} en ${r.ciclo}.`);
      alCambiar();
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={1}
        justifyContent="space-between"
        alignItems={{ md: 'center' }}
      >
        <Typography variant="body2" color="text.secondary">
          Ciclo vigente: <b>{ciclo}</b>. Un renglón por grado: cuántos grupos (letras) y el cupo de cada uno.
        </Typography>
        <Button
          variant="outlined"
          startIcon={<HistoryIcon />}
          onClick={copiarAnterior}
          disabled={ocupado}
          sx={{ flexShrink: 0, alignSelf: { xs: 'stretch', sm: 'flex-start', md: 'center' } }}
        >
          Copiar la estructura del ciclo anterior
        </Button>
      </Stack>

      {niveles.map((nivel) => (
        <Card key={nivel} variant="outlined">
          <CardContent sx={{ p: { xs: 1.5, sm: 2 }, '&:last-child': { pb: { xs: 1.5, sm: 2 } } }}>
            {/* Teléfono: nombre y «Quitar nivel» arriba, turno a todo lo ancho debajo. Pantallas anchas: un renglón. */}
            <Box
              sx={{
                mb: 1.5,
                display: 'grid',
                alignItems: 'center',
                gap: 1,
                gridTemplateColumns: { xs: '1fr auto', sm: '1fr 148px auto' },
                gridTemplateAreas: { xs: '"nombre quitar" "turno turno"', sm: '"nombre turno quitar"' },
              }}
            >
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600, gridArea: 'nombre' }}>
                {NOMBRE_NIVEL[nivel]}
              </Typography>
              <TextField
                select
                size="small"
                label="Turno"
                value={tabla.turnos[nivel] ?? 'Matutino'}
                onChange={(e) => setTabla({ ...tabla, turnos: { ...tabla.turnos, [nivel]: e.target.value } })}
                sx={{ gridArea: 'turno' }}
              >
                {TURNOS.map((t) => (
                  <MenuItem key={t} value={t}>
                    {t}
                  </MenuItem>
                ))}
              </TextField>
              <Button
                color="error"
                size="small"
                startIcon={<DeleteIcon />}
                onClick={() => setTabla(quitarNivel(tabla, nivel))}
                sx={{ gridArea: 'quitar' }}
              >
                Quitar nivel
              </Button>
            </Box>
            {/* Una lista de renglones, no una tabla: en el teléfono cada grado es un renglón con su control a la
                derecha, y en pantallas anchas las mismas columnas (fijas) alinean un nivel debajo del otro. */}
            <Box
              aria-hidden
              sx={{
                display: { xs: 'none', sm: 'grid' },
                gridTemplateColumns: COLUMNAS_DE_GRADO,
                columnGap: 1,
                pb: 1,
                fontSize: 'var(--ae-texto-sm)',
                fontWeight: 500,
                color: 'text.secondary',
              }}
            >
              <span>Grado</span>
              <span>Grupos</span>
              <span>Cupo por grupo</span>
            </Box>
            <Box
              component="ul"
              aria-label={`Grados de ${NOMBRE_NIVEL[nivel].toLowerCase()}`}
              sx={{ listStyle: 'none', m: 0, p: 0 }}
            >
              {tabla.filas
                .filter((f) => f.nivel === nivel)
                .map((f) => (
                  <Box
                    component="li"
                    key={f.grado}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: COLUMNAS_DE_GRADO,
                      columnGap: 1,
                      alignItems: 'center',
                      minHeight: { xs: 56, sm: 44 },
                      py: 0.5,
                      borderTop: 1,
                      borderColor: 'divider',
                    }}
                  >
                    <Typography
                      component="span"
                      sx={{ fontVariantNumeric: 'tabular-nums', fontSize: 'var(--ae-texto-sm)', fontWeight: 500 }}
                    >
                      {etiquetaDeGrado(nivel, f.grado)}
                    </Typography>
                    <Stack
                      direction="row"
                      alignItems="center"
                      useFlexGap
                      spacing={1}
                      sx={{ flexWrap: 'wrap', minWidth: 0 }}
                    >
                      <IconButton
                        size="small"
                        aria-label={`Quitar un grupo de ${etiquetaDeGrado(nivel, f.grado)}`}
                        disabled={f.letras <= 1}
                        onClick={() => setTabla(ajustarFila(tabla, nivel, f.grado, { letras: f.letras - 1 }))}
                        sx={BOTON_DE_PASO}
                      >
                        <RemoveIcon fontSize="small" />
                      </IconButton>
                      {/* Pantallas anchas: una ficha por letra. Teléfono: «A–C» en una sola pieza, para que − y + no se partan. */}
                      <Stack
                        direction="row"
                        useFlexGap
                        spacing={0.5}
                        sx={{ display: { xs: 'none', sm: 'flex' }, flexWrap: 'wrap' }}
                      >
                        {letrasHasta(f.letras).map((l) => (
                          <Chip key={l} label={l} size="small" color="primary" variant="outlined" />
                        ))}
                      </Stack>
                      <Chip
                        label={f.letras === 1 ? 'A' : `A–${letrasHasta(f.letras).at(-1)}`}
                        size="small"
                        color="primary"
                        variant="outlined"
                        sx={{ display: { xs: 'inline-flex', sm: 'none' }, fontVariantNumeric: 'tabular-nums' }}
                      />
                      <IconButton
                        size="small"
                        aria-label={`Agregar un grupo a ${etiquetaDeGrado(nivel, f.grado)}`}
                        disabled={f.letras >= LETRAS_MAX}
                        onClick={() => setTabla(ajustarFila(tabla, nivel, f.grado, { letras: f.letras + 1 }))}
                        sx={BOTON_DE_PASO}
                      >
                        <AddIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                    <TextField
                      size="small"
                      type="number"
                      autoComplete="off"
                      placeholder="Sin tope"
                      inputProps={{
                        min: 1,
                        max: 60,
                        'aria-label': `Cupo de cada grupo de ${etiquetaDeGrado(nivel, f.grado)}`,
                      }}
                      value={f.cupo ?? ''}
                      onChange={(e) =>
                        setTabla(
                          ajustarFila(tabla, nivel, f.grado, {
                            cupo: e.target.value === '' ? null : Number(e.target.value),
                          }),
                        )
                      }
                      sx={{ '& .MuiOutlinedInput-input': { px: 1.5 } }}
                    />
                  </Box>
                ))}
            </Box>
          </CardContent>
        </Card>
      ))}

      {faltan.length > 0 && (
        <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }} alignItems="center">
          <Typography variant="body2" color="text.secondary" sx={{ width: { xs: '100%', sm: 'auto' } }}>
            Agregar nivel:
          </Typography>
          {faltan.map((n: NivelEscolar) => (
            <Button
              key={n}
              size="small"
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => setTabla(agregarNivel(tabla, n))}
            >
              {NOMBRE_NIVEL[n]}
            </Button>
          ))}
        </Stack>
      )}

      <Card variant="outlined" sx={{ bgcolor: 'background.default' }}>
        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
          <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600, mb: 0.5 }}>
            Así quedará
          </Typography>
          <Typography variant="body2" aria-live="polite">
            {plural(totales.grupos, 'grupo', 'grupos')}
            {totales.lugares !== null ? `, cupo total de ${plural(totales.lugares, 'alumno', 'alumnos')}` : ''}.{' '}
            {vista
              ? vista.nuevos > 0
                ? `Se crearán ${plural(vista.nuevos, 'grupo nuevo', 'grupos nuevos')}${vista.existentes ? `; ${vista.existentes} ya existen y no se tocan` : ''}.`
                : 'Todos los grupos de la tabla ya existen.'
              : ''}
          </Typography>
          {errorVista && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              {errorVista}
            </Alert>
          )}
        </CardContent>
      </Card>

      <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1} justifyContent="flex-end">
        <Button onClick={alSeguir}>Seguir con las materias</Button>
        <Button variant="contained" onClick={crear} disabled={ocupado || !vista || vista.nuevos === 0 || !!errorVista}>
          {vista && vista.nuevos > 0 ? `Crear ${plural(vista.nuevos, 'grupo', 'grupos')}` : 'Nada nuevo que crear'}
        </Button>
      </Stack>
    </Stack>
  );
}
