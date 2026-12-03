'use client';

import * as React from 'react';
import { Alert, Button, Stack } from '@mui/material';

import { Cargando, EstadoError, Seccion, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { esProhibido, incidencias, type Incidencia } from '../../../lib/api';
import { ordenar } from './incidencias';
import { DialogoIncidencia, DialogoReportar, TarjetaIncidencia } from './piezas-incidencia';
import { TACTIL } from './tactil';

/**
 * Conducta dentro del expediente. La escuela ve todas las del alumno (el
 * maestro, las suyas) y puede reportar desde aquí; la familia ve las que se
 * le avisaron y marca «Enterado». Si no hay nada que enseñar a la familia, la
 * sección no aparece: un «sin reportes» le diría algo que la escuela quizá
 * todavía no decidió contarle.
 */
export function BloqueConducta({ alumnoId, nombre, grupo }: { alumnoId: string; nombre: string; grupo: string | null }) {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const tenantId = usuario?.tenantId ?? '';
  const esTutor = usuario?.rol === 'TUTOR';
  const [lista, setLista] = React.useState<Incidencia[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [vedado, setVedado] = React.useState(false);
  const [intento, setIntento] = React.useState(0);
  const [abierta, setAbierta] = React.useState<Incidencia | null>(null);
  const [reportando, setReportando] = React.useState(false);

  React.useEffect(() => {
    if (!tenantId || !permisos.puedeVerIncidencias) return;
    let vivo = true;
    setError(null);
    incidencias.listar(tenantId, { alumnoId }).then(
      (xs) => vivo && setLista(ordenar(xs)),
      (e) => vivo && (esProhibido(e) ? setVedado(true) : setError(e)),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, alumnoId, permisos.puedeVerIncidencias, intento]);

  if (!permisos.puedeVerIncidencias || vedado) return null;
  if (esTutor && lista !== null && lista.length === 0) return null;

  const pendientesFamilia = esTutor ? (lista ?? []).filter((i) => i.puede.enterado).length : 0;

  return (
    <Seccion
      titulo="Conducta"
      descripcion={esTutor ? 'Reportes que la escuela te compartió.' : 'Reportes e incidencias de este alumno.'}
      acciones={
        permisos.puedeReportarIncidencias && !esTutor ? (
          <Button variant="outlined" onClick={() => setReportando(true)} sx={TACTIL}>
            Reportar
          </Button>
        ) : undefined
      }
    >
      {error ? (
        <EstadoError error={error} onReintentar={() => setIntento((n) => n + 1)} compacto />
      ) : lista === null ? (
        <Cargando etiqueta="Cargando reportes…" />
      ) : lista.length === 0 ? (
        <Alert severity="info" variant="outlined">
          Sin reportes de conducta{usuario?.rol === 'DOCENTE' ? ' tuyos' : ''}.
        </Alert>
      ) : (
        <Stack spacing={1.5}>
          {pendientesFamilia > 0 && (
            <Alert severity="warning">
              {pendientesFamilia === 1 ? 'Hay un reporte que aún no marcas como leído.' : `Hay ${pendientesFamilia} reportes que aún no marcas como leídos.`}
            </Alert>
          )}
          {lista.map((i) => (
            <TarjetaIncidencia key={i.id} i={i} conAlumno={false} onAbrir={() => setAbierta(i)} />
          ))}
        </Stack>
      )}

      {abierta && (
        <DialogoIncidencia
          tenantId={tenantId}
          incidencia={abierta}
          onCerrar={() => setAbierta(null)}
          onCambio={(i) => {
            setAbierta(i);
            setLista((xs) => (xs ? ordenar(xs.map((x) => (x.id === i.id ? i : x))) : xs));
          }}
        />
      )}
      {reportando && (
        <DialogoReportar
          tenantId={tenantId}
          alumnos={[]}
          alumnoFijo={{ id: alumnoId, nombre, grupo }}
          onCerrar={() => setReportando(false)}
          onCreada={(i) => {
            setReportando(false);
            setLista((xs) => ordenar([i, ...(xs ?? [])]));
          }}
        />
      )}
    </Seccion>
  );
}
