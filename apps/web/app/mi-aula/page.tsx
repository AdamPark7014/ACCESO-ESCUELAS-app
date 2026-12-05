'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, Button, Divider, LinearProgress, Paper, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  FilaKpis,
  Kpi,
  Pagina,
  Seccion,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  miAula,
  type ItemQueSigue,
  type LoQueSigueAlumno,
  type PromediosAlumno,
} from '../../lib/api';
import { ZONA_ESCOLAR } from '../../lib/reloj';
import { DialogoCuestionario } from './_piezas/cuestionario';
import { DialogoEntregar } from './_piezas/entregar';
import { nombreDePila } from '../../lib/nombre';
import { enlaceDeTarea, promedioDeMaterias } from './_piezas/calificaciones';

/* ══════════════════════════════════════════════════════════════════════════
   MIS CLASES — la portada del alumno con cuenta propia (boceto v2 aprobado)

   Lo que el alumno viene a resolver, en este orden:
     1. ¿Qué me toca?           ← lo que sigue, con su botón (entregar,
                                   contestar, entregar tarde)
     2. ¿Cómo me fue?           ← calificaciones nuevas con la retroalimentación
     3. ¿Cómo voy en el periodo? ← promedio por materia
   ══════════════════════════════════════════════════════════════════════════ */

const FECHA = new Intl.DateTimeFormat('es-MX', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: ZONA_ESCOLAR,
});
const HOY = new Intl.DateTimeFormat('es-MX', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: ZONA_ESCOLAR,
});
const cuando = (iso: string | null) => (iso ? FECHA.format(new Date(iso)) : 'sin fecha');

function etiquetaAccion(i: ItemQueSigue): string | null {
  if (i.tipoEntrega === 'PAPEL') return null;
  if (!i.seAcepta) return null;
  if (i.cuestionario) return 'Contestar';
  if (i.devuelta) return 'Corregir';
  return i.grupo === 'VENCIDA' ? 'Entregar tarde' : 'Entregar';
}

function detalle(i: ItemQueSigue): string {
  const partes = [i.curso];
  if (i.grupo === 'VENCIDA') {
    partes.push(
      i.seAcepta && i.aceptaHasta
        ? `venció; se acepta hasta ${cuando(i.aceptaHasta)}`
        : i.seAcepta
          ? 'venció; todavía se acepta'
          : `venció ${cuando(i.venceEn)}; ya no se acepta`,
    );
  } else partes.push(i.grupo === 'SIN_FECHA' ? 'sin fecha' : cuando(i.venceEn));
  if (i.cuestionario) {
    partes.push(
      i.cuestionario.minutos ? `cuestionario de ${i.cuestionario.minutos} min` : 'cuestionario',
    );
  }
  if (i.tipoEntrega === 'PAPEL') partes.push('se entrega en clase');
  if (i.seAcepta && i.restantes !== null && i.intentosUsados > 0) {
    partes.push(i.restantes === 0 ? 'último intento' : `te quedan ${i.restantes + 1} intentos`);
  }
  if (i.devuelta) partes.push(i.seAcepta ? 'te la devolvieron para corregir' : 'devuelta; ya no se acepta');
  return partes.join(' · ');
}

export default function MiAulaPage() {
  const permisos = usePermisos();
  const yo = useUsuario();
  const tenantId = yo?.tenantId ?? null;
  const [sigue, setSigue] = React.useState<LoQueSigueAlumno | null>(null);
  const [promedios, setPromedios] = React.useState<PromediosAlumno | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [abierta, setAbierta] = React.useState<ItemQueSigue | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    // Por separado: si los promedios fallan, lo que sigue (lo urgente) se ve igual.
    const [s, p] = await Promise.allSettled([
      miAula.loQueSigue(tenantId),
      miAula.promedios(tenantId),
    ]);
    if (s.status === 'fulfilled') setSigue(s.value);
    else setError(s.reason);
    if (p.status === 'fulfilled') setPromedios(p.value);
    else setPromedios({ periodo: null, cursos: [] });
  }, [tenantId]);
  React.useEffect(() => {
    if (yo?.rol === 'ALUMNO') void cargar();
  }, [cargar, yo?.rol]);

  if (yo && yo.rol !== 'ALUMNO') {
    return (
      <Pagina titulo="Mis clases">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Esta pantalla es del alumno"
          descripcion={
            permisos.esTutor
              ? 'Lo de tus hijos está en «Mi familia».'
              : 'Las clases del plantel están en «Aula».'
          }
        />
      </Pagina>
    );
  }

  // Las vencidas que ya no se aceptan también salen (al final y sin botón):
  // esconderlas decía «Estás al día» a quien debía tareas.
  const pendientes = sigue
    ? [
        ...sigue.vencidas.filter((v) => v.seAcepta),
        ...sigue.hoy,
        ...sigue.pronto,
        ...sigue.sinFecha,
        ...sigue.vencidas.filter((v) => !v.seAcepta),
      ]
    : [];
  const atrasadas = sigue?.vencidas.filter((v) => v.seAcepta && v.tipoEntrega !== 'PAPEL') ?? [];
  const primeraConAccion = pendientes.find((i) => etiquetaAccion(i))?.tareaId ?? null;
  const cursosConNota = (promedios?.cursos ?? []).filter((c) => c.total !== null);
  // La misma cuenta que «Mis calificaciones» (`calificaciones.ts`): las dos pantallas no se contradicen.
  const promedioGeneral = promedioDeMaterias(promedios?.cursos ?? []);
  const nombre = nombreDePila(yo?.nombre);

  return (
    <Pagina
      titulo={nombre ? `Hola, ${nombre}` : 'Mis clases'}
      descripcion={`${HOY.format(new Date())}${promedios?.periodo ? ` · ${promedios.periodo.nombre}` : ''}`}
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {error == null && (
        <FilaKpis>
          <Kpi
            cargando={!sigue}
            etiqueta="Vence hoy"
            valor={sigue?.hoy.length ?? 0}
            ayuda={sigue?.hoy[0] ? `${sigue.hoy[0].curso}` : 'nada por hoy'}
            tono={sigue?.hoy.length ? 'aviso' : undefined}
            href="#lo-que-sigue"
            etiquetaEnlace="Ver lo que sigue"
          />
          <Kpi
            cargando={!sigue}
            etiqueta="Esta semana"
            valor={sigue?.pronto.length ?? 0}
            ayuda={
              sigue
                ? `${sigue.pronto.filter((p) => p.cuestionario).length} con cuestionario`
                : undefined
            }
            href="#lo-que-sigue"
            etiquetaEnlace="Ver lo que sigue"
          />
          <Kpi
            cargando={!sigue}
            etiqueta="Atrasadas que aún se aceptan"
            valor={atrasadas.length}
            tono={atrasadas.length ? 'aviso' : undefined}
            href="#lo-que-sigue"
            etiquetaEnlace="Ver lo que sigue"
          />
          <Kpi
            cargando={!promedios}
            etiqueta="Promedio del periodo"
            valor={promedioGeneral ?? '—'}
            ayuda={`${cursosConNota.length} materias con nota`}
            href={promedios && promedios.cursos.length > 0 ? '/mi-aula/calificaciones' : undefined}
            etiquetaEnlace="Ver mis calificaciones"
          />
        </FilaKpis>
      )}

      <Seccion id="lo-que-sigue" titulo="Lo que sigue">
        {!sigue && error == null && <Cargando etiqueta="Buscando tus tareas…" alto={160} />}
        {sigue && pendientes.length === 0 && (
          <EstadoVacio
            icono={<CheckCircleIcon />}
            titulo="Estás al día"
            descripcion="No tienes tareas pendientes. Cuando tus maestros dejen algo nuevo aparecerá aquí."
          />
        )}
        {pendientes.length > 0 && (
          <Paper variant="outlined" component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {pendientes.map((i, n) => {
              const accion = etiquetaAccion(i);
              return (
                <li key={i.tareaId}>
                  {n > 0 && <Divider component="div" />}
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={{ xs: 1, sm: 2 }}
                    alignItems={{ sm: 'center' }}
                    sx={{ px: 2, py: 1.5 }}
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={600}>
                        {i.cursoId ? (
                          <Link href={enlaceDeTarea(i.cursoId, i.tareaId)} style={{ color: 'var(--ae-enlace)' }}>
                            {i.titulo}
                          </Link>
                        ) : (
                          i.titulo
                        )}
                      </Typography>
                      {/* En 14 y no en el «caption» de 12: en una cuenta con pocas tareas era el texto más abundante y el
                          cuerpo de la página salía en 12 contra 14 en las demás (capataz `canon-cuerpo`). */}
                      <Typography
                        variant="body2"
                        component="p"
                        sx={{
                          color:
                            i.grupo === 'VENCIDA' || i.grupo === 'HOY'
                              ? 'var(--ae-aviso)'
                              : 'var(--ae-texto-suave)',
                        }}
                      >
                        {i.grupo === 'HOY' ? 'Vence hoy · ' : ''}
                        {detalle(i)}
                      </Typography>
                      {i.devuelta && i.observacion && (
                        <Typography variant="body2" sx={{ mt: 0.5, fontStyle: 'italic' }}>
                          «{i.observacion}»
                        </Typography>
                      )}
                    </Box>
                    {accion && (
                      <Button
                        // Un solo botón principal: el de lo más urgente.
                        variant={i.tareaId === primeraConAccion ? 'contained' : 'outlined'}
                        onClick={() => setAbierta(i)}
                        aria-label={`${accion}: ${i.titulo}`}
                        sx={{ alignSelf: { xs: 'flex-start', sm: 'center' } }}
                      >
                        {accion}
                      </Button>
                    )}
                  </Stack>
                </li>
              );
            })}
          </Paper>
        )}
      </Seccion>

      {sigue && sigue.recientes.length > 0 && (
        <Seccion
          titulo="Calificaciones nuevas"
          descripcion="De las últimas dos semanas."
          acciones={
            <Button component={Link} href="/mi-aula/calificaciones" variant="outlined" size="small">
              Ver todas mis calificaciones
            </Button>
          }
        >
          <Stack spacing={1}>
            {sigue.recientes.map((r) => (
              <Paper key={r.tareaId} variant="outlined" sx={{ px: 2, py: 1.5 }}>
                <Stack direction="row" spacing={2} alignItems="center">
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={600}>
                      {r.cursoId ? (
                        <Link href={enlaceDeTarea(r.cursoId, r.tareaId)} style={{ color: 'var(--ae-enlace)' }}>
                          {r.titulo}
                        </Link>
                      ) : (
                        r.titulo
                      )}
                    </Typography>
                    <Typography variant="body2" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {r.curso}
                    </Typography>
                    {r.observacion && (
                      <Typography variant="body2" sx={{ mt: 0.5, fontStyle: 'italic' }}>
                        «{r.observacion}»
                      </Typography>
                    )}
                  </Box>
                  <Typography variant="h4" component="p" className="ae-cifras">
                    {r.calificacion}
                  </Typography>
                </Stack>
              </Paper>
            ))}
          </Stack>
        </Seccion>
      )}

      {promedios && promedios.cursos.length > 0 && (
        <Seccion
          id="promedio-por-materia"
          titulo="Promedio por materia"
          descripcion={promedios.periodo?.nombre ?? 'Periodo actual'}
        >
          <Paper variant="outlined" sx={{ px: 2, py: 1 }}>
            {promedios.cursos.map((c, n) => (
              <Box key={c.cursoId}>
                {n > 0 && <Divider />}
                <Stack direction="row" spacing={2} alignItems="center" sx={{ py: 1.25 }}>
                  <Typography
                    variant="body2"
                    sx={{ width: { xs: 120, sm: 200 }, flexShrink: 0 }}
                    noWrap
                    title={c.curso}
                  >
                    {c.curso}
                  </Typography>
                  <Box sx={{ flex: 1 }}>
                    <LinearProgress
                      variant="determinate"
                      value={c.total === null ? 0 : Math.max(0, Math.min(100, c.total))}
                      aria-label={`Promedio de ${c.curso}`}
                      sx={{ height: 8, borderRadius: 'var(--ae-radio-pill)' }}
                    />
                  </Box>
                  <Typography
                    variant="body2"
                    className="ae-cifras"
                    sx={{ width: 48, textAlign: 'right' }}
                  >
                    {c.total === null ? '—' : c.total}
                  </Typography>
                </Stack>
              </Box>
            ))}
          </Paper>
        </Seccion>
      )}

      {abierta && tenantId && abierta.cuestionario && (
        <DialogoCuestionario
          tenantId={tenantId}
          tarea={abierta}
          onCerrar={(cambio) => {
            setAbierta(null);
            if (cambio) void cargar();
          }}
        />
      )}
      {abierta && tenantId && !abierta.cuestionario && (
        <DialogoEntregar
          tenantId={tenantId}
          tarea={abierta}
          onCerrar={(cambio) => {
            setAbierta(null);
            if (cambio) void cargar();
          }}
        />
      )}
    </Pagina>
  );
}
