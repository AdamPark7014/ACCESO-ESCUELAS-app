'use client';

import * as React from 'react';
import { Card, CardContent, Divider, Stack, Typography } from '@mui/material';

import { Seccion, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { horario, type FaltasDeMateria } from '../../../lib/api';

/**
 * Faltas y retardos por materia (pase por clase, últimos 120 días). Solo
 * aparece si hay pases tomados: en primaria la asistencia es por día y esta
 * sección sobraría.
 */
export function BloquePorMateria({ alumnoId }: { alumnoId: string }) {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const tenantId = usuario?.tenantId ?? '';
  const [filas, setFilas] = React.useState<FaltasDeMateria[] | null>(null);

  React.useEffect(() => {
    if (!tenantId || !permisos.puedeVerHorario) return;
    let vivo = true;
    horario.porMateria(tenantId, alumnoId).then(
      (xs) => vivo && setFilas(xs),
      () => vivo && setFilas([]),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, alumnoId, permisos.puedeVerHorario]);

  if (!filas || filas.length === 0) return null;
  return (
    <Seccion titulo="Asistencia por materia" descripcion="Pase de lista de cada clase, últimos cuatro meses.">
      <Card>
        <CardContent>
          <Stack spacing={1} divider={<Divider flexItem />}>
            {filas.map((f) => (
              <Stack key={f.cursoId} direction="row" spacing={2} justifyContent="space-between" alignItems="baseline">
                <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {f.materia}
                </Typography>
                <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', color: f.faltas ? 'var(--ae-acceso-denegado)' : 'var(--ae-texto-suave)', whiteSpace: 'nowrap' }}>
                  {f.faltas} {f.faltas === 1 ? 'falta' : 'faltas'} · {f.retardos} {f.retardos === 1 ? 'retardo' : 'retardos'}
                  {f.justificadas ? ` · ${f.justificadas} justificadas` : ''} de {f.clases} {f.clases === 1 ? 'clase' : 'clases'}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </CardContent>
      </Card>
    </Seccion>
  );
}
