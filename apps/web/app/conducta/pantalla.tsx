'use client';

import * as React from 'react';
import { Button, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import AddIcon from '@mui/icons-material/AddOutlined';
import ReportIcon from '@mui/icons-material/ReportOutlined';

import { Cargando, EstadoError, EstadoVacio, Pagina, usePermisos } from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { asistenciaEscolar, incidencias, type EstadoIncidencia, type Incidencia } from '../../lib/api';
import { ordenar } from './_piezas/incidencias';
import { DialogoIncidencia, DialogoReportar, TarjetaIncidencia, type OpcionAlumno } from './_piezas/piezas-incidencia';
import { TACTIL } from './_piezas/tactil';

type Filtro = 'PENDIENTES' | EstadoIncidencia | 'TODAS';

/**
 * La bandeja de conducta. Prefectura y dirección ven todo el plantel; el
 * maestro, lo que él reportó. Lo pendiente (abierto o en seguimiento) va
 * primero y lo grave arriba.
 */
export function PantallaConducta() {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const tenantId = usuario?.tenantId ?? '';
  const esDocente = usuario?.rol === 'DOCENTE';
  const [filtro, setFiltro] = React.useState<Filtro>('PENDIENTES');
  const [lista, setLista] = React.useState<Incidencia[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [intento, setIntento] = React.useState(0);
  const [abierta, setAbierta] = React.useState<Incidencia | null>(null);
  const [reportando, setReportando] = React.useState(false);
  const [alumnos, setAlumnos] = React.useState<OpcionAlumno[]>([]);

  React.useEffect(() => {
    if (!tenantId) return;
    let vivo = true;
    setError(null);
    const estado = filtro === 'PENDIENTES' || filtro === 'TODAS' ? undefined : filtro;
    incidencias.listar(tenantId, { estado }).then(
      (xs) => vivo && setLista(ordenar(filtro === 'PENDIENTES' ? xs.filter((i) => i.estado !== 'CERRADA') : xs)),
      (e) => vivo && setError(e),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, filtro, intento]);

  React.useEffect(() => {
    if (!reportando || alumnos.length || !tenantId) return;
    asistenciaEscolar.roster(tenantId).then(
      (xs) => setAlumnos(xs.filter((a) => a.activo).map((a) => ({ id: a.id, nombre: a.persona.nombre, grupo: a.grupo?.nombre ?? null }))),
      () => setAlumnos([]),
    );
  }, [reportando, alumnos.length, tenantId]);

  const reemplazar = (i: Incidencia) => {
    setAbierta(i);
    setLista((xs) => (xs ? ordenar(xs.map((x) => (x.id === i.id ? i : x))) : xs));
  };

  return (
    <Pagina
      titulo="Conducta"
      descripcion={esDocente ? 'Los reportes que tú levantaste.' : 'Reportes de conducta e incidencias del plantel.'}
      acciones={
        permisos.puedeReportarIncidencias ? (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setReportando(true)} sx={TACTIL}>
            Reportar
          </Button>
        ) : undefined
      }
    >
      <ToggleButtonGroup
        exclusive
        size="small"
        value={filtro}
        onChange={(_, v: Filtro | null) => v && setFiltro(v)}
        aria-label="Qué incidencias ver"
        data-scroll-x
        // Se desliza de lado a propósito en el teléfono: sin barra nativa y con desvanecido al borde.
        sx={{ maxWidth: '100%', overflowX: 'auto', alignSelf: 'flex-start', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' }, maskImage: { xs: 'linear-gradient(90deg, #000 calc(100% - 24px), transparent)', sm: 'none' }, '& .MuiToggleButton-root': { ...TACTIL, px: 2, py: 0.5, textTransform: 'none', whiteSpace: 'nowrap', flexShrink: 0 } }}
      >
        <ToggleButton value="PENDIENTES">Pendientes</ToggleButton>
        <ToggleButton value="ABIERTA">Abiertas</ToggleButton>
        <ToggleButton value="EN_SEGUIMIENTO">En seguimiento</ToggleButton>
        <ToggleButton value="CERRADA">Cerradas</ToggleButton>
        <ToggleButton value="TODAS">Todas</ToggleButton>
      </ToggleButtonGroup>

      {error ? (
        <EstadoError error={error} onReintentar={() => setIntento((n) => n + 1)} />
      ) : lista === null ? (
        <Cargando etiqueta="Cargando incidencias…" alto={240} />
      ) : lista.length === 0 ? (
        <EstadoVacio
          icono={<ReportIcon />}
          titulo={filtro === 'PENDIENTES' ? 'No hay incidencias pendientes' : 'No hay incidencias con este filtro'}
          descripcion={
            permisos.puedeReportarIncidencias
              ? 'Cuando pase algo con un alumno, repórtalo aquí: prefectura y dirección lo ven al momento, y la familia solo cuando ellos decidan avisarle.'
              : undefined
          }
          accion={
            permisos.puedeReportarIncidencias ? (
              <Button variant="outlined" onClick={() => setReportando(true)} sx={TACTIL}>
                Reportar una incidencia
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Stack spacing={1.5}>
          {lista.map((i) => (
            <TarjetaIncidencia key={i.id} i={i} onAbrir={() => setAbierta(i)} />
          ))}
        </Stack>
      )}

      {abierta && <DialogoIncidencia tenantId={tenantId} incidencia={abierta} onCerrar={() => setAbierta(null)} onCambio={reemplazar} />}
      {reportando && (
        <DialogoReportar
          tenantId={tenantId}
          alumnos={alumnos}
          onCerrar={() => setReportando(false)}
          onCreada={(i) => {
            setReportando(false);
            setLista((xs) => ordenar([i, ...(xs ?? [])]));
            setAbierta(i);
          }}
        />
      )}
    </Pagina>
  );
}
