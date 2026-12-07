'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import HistoryIcon from '@mui/icons-material/HistoryRounded';
import type { NivelEscolar } from '@escuela/dominio';

import { Cargando, EstadoVacio, useAviso } from '../../../components/ui';
import { asistente, type CargaDelNivel, type PlanDeMaterias } from '../../../lib/api-asistente';
import {
  NOMBRE_NIVEL,
  asignacionInicial,
  avanceDeCarga,
  avisosDeTope,
  cambiosDeCarga,
  celda,
  horasProyectadas,
  nombreCorto,
  titularDaTodas,
  type Asignacion,
  sinNivel,
} from './_piezas/asistente';

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-MX')} ${n === 1 ? uno : varios}`;
/** En preescolar y primaria una titular da casi todo: se ofrece el atajo por grupo. */
const CON_TITULAR: NivelEscolar[] = ['PREESCOLAR', 'PRIMARIA'];

/** Paso 4: quién da qué materia a qué grupo. Al guardar se crea cada clase con su titular. */
export function PasoCarga({
  tenantId,
  alCambiar,
  alSeguir,
}: {
  tenantId: string;
  alCambiar: () => void;
  alSeguir: () => void;
}) {
  const aviso = useAviso();
  const [niveles, setNiveles] = React.useState<NivelEscolar[] | null>(null);
  const [nivel, setNivel] = React.useState<NivelEscolar | null>(null);
  const [carga, setCarga] = React.useState<CargaDelNivel | null>(null);
  const [asig, setAsig] = React.useState<Asignacion>({});
  const [ocupado, setOcupado] = React.useState(false);
  /** En el teléfono se arma un grupo a la vez (13 grupos × 5 materias en una sola tira no se recorren). */
  const [grupoMovil, setGrupoMovil] = React.useState<string | null>(null);

  React.useEffect(() => {
    asistente
      .materias(tenantId)
      .then((p: PlanDeMaterias) => {
        const conPlan = p.niveles.filter((n) => n.grados.some((g) => !g.propuesto)).map((n) => n.nivel);
        setNiveles(conPlan);
        setNivel((v) => v ?? conPlan[0] ?? null);
      })
      .catch((e) => {
        aviso.desdeError(e);
        setNiveles([]);
      });
  }, [tenantId, aviso]);

  const cargar = React.useCallback(async () => {
    if (!nivel) return;
    setCarga(null);
    try {
      const c = await asistente.carga(tenantId, nivel);
      setCarga(c);
      setAsig(asignacionInicial(c));
    } catch (e) {
      aviso.desdeError(e);
    }
  }, [tenantId, nivel, aviso]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!niveles) return <Cargando etiqueta="Leyendo el plan de materias…" alto={240} />;
  if (!niveles.length || !nivel) {
    return (
      <EstadoVacio
        titulo="Primero el plan de materias"
        descripcion="La carga se arma con las materias guardadas de cada grado. Guarda el plan en el paso «Materias»."
      />
    );
  }

  const selector =
    niveles.length > 1 ? (
      <ToggleButtonGroup
        exclusive
        size="small"
        value={nivel}
        onChange={(_e, v: NivelEscolar | null) => v && setNivel(v)}
        aria-label="Nivel"
        sx={{ flexWrap: 'wrap' }}
      >
        {niveles.map((n) => (
          <ToggleButton
            key={n}
            value={n}
            sx={{ minHeight: { xs: 44, md: 36 }, px: 2, '@media (pointer: coarse)': { minHeight: 44 } }}
          >
            {NOMBRE_NIVEL[n]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    ) : null;

  if (!carga) {
    return (
      <Stack spacing={2}>
        {selector}
        <Cargando etiqueta="Armando la tabla de grupos y materias…" alto={240} />
      </Stack>
    );
  }
  if (!carga.docentes.length) {
    return (
      <Stack spacing={2}>
        {selector}
        <EstadoVacio
          titulo="Todavía no hay personal"
          descripcion="Sube la plantilla del personal en el paso anterior para poder elegir a cada maestro."
        />
      </Stack>
    );
  }

  const horas = horasProyectadas(carga, asig);
  const avisos = avisosDeTope(carga, asig);
  const cambios = cambiosDeCarga(carga, asig);
  const avance = avanceDeCarga(carga, asig);
  const nombre = new Map(carga.docentes.map((d) => [d.id, d.nombre]));
  const conTitular = CON_TITULAR.includes(nivel);
  const materiasDe = (grado: number | null) => (grado ? (carga.materiasPorGrado[grado] ?? []) : []);
  const iVisible = Math.max(
    0,
    carga.grupos.findIndex((g) => g.id === grupoMovil),
  );
  const grupoVisible = carga.grupos[iVisible];
  const siguienteGrupo = carga.grupos[iVisible + 1];
  // Materias en el orden en que aparecen, para las filas de la tabla de escritorio.
  const todasLasMaterias = [
    ...new Map(
      Object.values(carga.materiasPorGrado)
        .flat()
        .map((m) => [m.materiaId, m]),
    ).values(),
  ];

  const elegir = (grupoId: string, materiaId: string, usuarioId: string) =>
    setAsig((a) => ({ ...a, [celda(grupoId, materiaId)]: usuarioId || null }));

  const copiarAnterior = async () => {
    setOcupado(true);
    try {
      const r = await asistente.cargaAnterior(tenantId, nivel);
      if (!r.ciclo || !r.celdas.length) {
        aviso.info('No hay carga del ciclo anterior con los mismos grupos para copiar.');
        return;
      }
      setAsig((a) => {
        const s = { ...a };
        for (const c of r.celdas) s[celda(c.grupoId, c.materiaId)] = c.usuarioId;
        return s;
      });
      aviso.exito(
        `Se copiaron ${plural(r.celdas.length, 'asignación', 'asignaciones')} de ${r.ciclo}. Revisa y guarda.`,
      );
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const guardar = async () => {
    setOcupado(true);
    try {
      const r = await asistente.guardarCarga(tenantId, nivel, cambios);
      aviso.exito(
        `${plural(r.asignados, 'clase asignada', 'clases asignadas')}${r.cursosCreados ? `, ${plural(r.cursosCreados, 'nueva', 'nuevas')}` : ''}.`,
      );
      if (r.avisos.length) {
        aviso.aviso(r.avisos.map((a) => `${a.nombre}: ${a.horas} de ${a.tope} h`).join(' · '), 'Pasan de su tope');
      }
      alCambiar();
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const SelectorDocente = ({
    grupoId,
    materiaId,
    etiqueta,
  }: {
    grupoId: string;
    materiaId: string;
    etiqueta: string;
  }) => {
    const valor = asig[celda(grupoId, materiaId)] ?? '';
    return (
      <TextField
        select
        size="small"
        fullWidth
        value={valor}
        onChange={(e) => elegir(grupoId, materiaId, e.target.value)}
        SelectProps={{
          displayEmpty: true,
          renderValue: (v) =>
            v ? (
              nombreCorto(nombre.get(String(v)) ?? '')
            ) : (
              <Box component="span" sx={{ color: 'text.secondary' }}>
                Elegir maestro
              </Box>
            ),
        }}
        inputProps={{ 'aria-label': etiqueta }}
        sx={{
          minWidth: 136,
          '& .MuiOutlinedInput-notchedOutline': valor ? undefined : { borderStyle: 'dashed' },
        }}
      >
        {carga.docentes.map((d) => (
          <MenuItem key={d.id} value={d.id}>
            {d.nombre}
            <Box component="span" sx={{ ml: 1, color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
              {horas.get(d.id) ?? 0}
              {d.topeHorasSemana ? `/${d.topeHorasSemana}` : ''} h
            </Box>
          </MenuItem>
        ))}
      </TextField>
    );
  };

  const Titular = ({ grupoId, nombreGrupo }: { grupoId: string; nombreGrupo: string }) => (
    <TextField
      select
      size="small"
      fullWidth
      value=""
      onChange={(e) => e.target.value && setAsig((a) => titularDaTodas(carga, a, grupoId, e.target.value))}
      SelectProps={{
        displayEmpty: true,
        renderValue: () => (
          <Box component="span" sx={{ color: 'primary.main', fontWeight: 500 }}>
            Elegir titular
          </Box>
        ),
      }}
      inputProps={{ 'aria-label': `La titular da todas las materias en ${nombreGrupo}` }}
      sx={{ minWidth: 136 }}
    >
      {carga.docentes.map((d) => (
        <MenuItem key={d.id} value={d.id}>
          {d.nombre}
        </MenuItem>
      ))}
    </TextField>
  );

  return (
    <Stack spacing={2}>
      {selector}
      <Typography variant="body2" color="text.secondary">
        {conTitular
          ? 'En «Elegir titular» pon a la maestra de cada grupo: se le asignan todas sus materias. Después cambia solo las especiales (inglés, educación física). '
          : 'Elige al maestro de cada materia en cada grupo. '}
        Las horas salen del plan de materias; pasarse del tope de un maestro solo avisa.
      </Typography>

      {/* Escritorio: materias × grupos, como la hoja que ya usan las escuelas. */}
      <Box
        data-scroll-x
        sx={{
          display: { xs: 'none', md: 'block' },
          // Nunca más ancha que la página: la tabla corre por dentro, con la columna de materias fija a la izquierda.
          minWidth: 0,
          maxWidth: '100%',
          overflowX: 'auto',
          scrollbarWidth: 'thin',
          '& tbody th, & thead th:first-of-type': {
            position: 'sticky',
            left: 0,
            zIndex: 1,
            bgcolor: 'background.paper',
            boxShadow: (t) => `inset -1px 0 0 ${t.palette.divider}`,
          },
          border: 1,
          borderColor: 'divider',
          borderRadius: 'var(--ae-radio-md, 8px)',
        }}
      >
        <Box
          component="table"
          sx={{
            borderCollapse: 'collapse',
            minWidth: '100%',
            fontSize: 'var(--ae-texto-sm)',
            '& th': { textAlign: 'left', fontWeight: 500, color: 'text.secondary', p: 1, whiteSpace: 'nowrap' },
            // Renglones de 44 px: separador con sombra (no suma alto) y casi sin relleno vertical.
            '& td': {
              px: 1,
              py: 0.25,
              boxShadow: (t) => `inset 0 1px 0 ${t.palette.divider}`,
              verticalAlign: 'middle',
              '@media (pointer: coarse)': { py: 0 },
            },
          }}
        >
          <thead>
            <tr>
              <th scope="col">Materia</th>
              {carga.grupos.map((g) => (
                <th key={g.id} scope="col">
                  {g.nombre}
                </th>
              ))}
            </tr>
            {conTitular && (
              <tr>
                <th scope="row">Titular</th>
                {carga.grupos.map((g) => (
                  <Box component="th" key={g.id} sx={{ fontWeight: 400 }}>
                    <Titular grupoId={g.id} nombreGrupo={g.nombre} />
                  </Box>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {todasLasMaterias.map((m) => (
              <tr key={m.materiaId}>
                <Box component="th" scope="row" sx={{ fontWeight: 500, color: 'text.primary !important' }}>
                  {sinNivel(m.nombre)}
                  {m.horasSemana !== null && (
                    <Box component="span" sx={{ ml: 1, color: 'text.secondary', fontWeight: 400 }}>
                      {m.horasSemana} h
                    </Box>
                  )}
                </Box>
                {carga.grupos.map((g) => (
                  <td key={g.id}>
                    {materiasDe(g.grado).some((x) => x.materiaId === m.materiaId) ? (
                      <SelectorDocente grupoId={g.id} materiaId={m.materiaId} etiqueta={`${m.nombre} de ${g.nombre}`} />
                    ) : (
                      <Box component="span" sx={{ color: 'text.secondary' }}>
                        —
                      </Box>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </Box>
      </Box>

      {/* Teléfono y tablet angosta: un grupo a la vez, una materia por renglón, con su avance en el selector. */}
      <Stack spacing={1.5} sx={{ display: { xs: 'flex', md: 'none' } }}>
        <TextField select label="Grupo" value={grupoVisible?.id ?? ''} onChange={(e) => setGrupoMovil(e.target.value)}>
          {carga.grupos.map((g) => {
            const ms = materiasDe(g.grado);
            const listas = ms.filter((m) => asig[celda(g.id, m.materiaId)]).length;
            return (
              <MenuItem key={g.id} value={g.id}>
                {`${g.nombre} — ${listas} de ${plural(ms.length, 'materia', 'materias')} con maestro`}
              </MenuItem>
            );
          })}
        </TextField>
        {grupoVisible &&
          [grupoVisible].map((g) => (
            <Card key={g.id} variant="outlined">
              <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600, mb: 1 }}>
                  {g.nombre}
                </Typography>
                {conTitular && (
                  <Box sx={{ mb: 1 }}>
                    <Titular grupoId={g.id} nombreGrupo={g.nombre} />
                  </Box>
                )}
                <Stack spacing={1}>
                  {materiasDe(g.grado).map((m) => (
                    <Stack key={m.materiaId} spacing={0.5}>
                      <Typography variant="body2">
                        {sinNivel(m.nombre)}
                        {m.horasSemana !== null ? ` · ${m.horasSemana} h` : ''}
                      </Typography>
                      <SelectorDocente grupoId={g.id} materiaId={m.materiaId} etiqueta={`${m.nombre} de ${g.nombre}`} />
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          ))}
        {siguienteGrupo && (
          <Button variant="outlined" onClick={() => setGrupoMovil(siguienteGrupo.id)}>
            Siguiente: {siguienteGrupo.nombre}
          </Button>
        )}
      </Stack>

      {avisos.length > 0 && (
        <Alert severity="warning">
          {avisos.map((a) => `${a.nombre} quedaría con ${a.horas} horas por semana; su tope es ${a.tope}.`).join(' ')}{' '}
          Se puede guardar igual.
        </Alert>
      )}

      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }} aria-label="Horas por maestro">
        {carga.docentes
          .filter((d) => (horas.get(d.id) ?? 0) > 0)
          .map((d) => {
            const h = horas.get(d.id) ?? 0;
            const pasa = d.topeHorasSemana !== null && h > d.topeHorasSemana;
            return (
              <Chip
                key={d.id}
                size="small"
                variant="outlined"
                color={pasa ? 'warning' : 'default'}
                label={`${nombreCorto(d.nombre)} · ${h}${d.topeHorasSemana ? ` de ${d.topeHorasSemana}` : ''} h`}
              />
            );
          })}
      </Stack>

      <Stack direction={{ xs: 'column-reverse', sm: 'row' }} useFlexGap spacing={1} alignItems={{ sm: 'center' }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: { sm: 1 }, minWidth: 0 }}>
          {avance.conMaestro} de {plural(avance.celdas, 'clase', 'clases')} con maestro.
        </Typography>
        <Button startIcon={<HistoryIcon />} onClick={copiarAnterior} disabled={ocupado}>
          Copiar del ciclo anterior
        </Button>
        <Button onClick={alSeguir}>Seguir con los alumnos</Button>
        <Button variant="contained" onClick={guardar} disabled={ocupado || cambios.length === 0}>
          {cambios.length ? `Guardar ${plural(cambios.length, 'clase', 'clases')}` : 'Sin cambios'}
        </Button>
      </Stack>
    </Stack>
  );
}
