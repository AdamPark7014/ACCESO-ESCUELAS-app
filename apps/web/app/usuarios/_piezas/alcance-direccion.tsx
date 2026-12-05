'use client';

import * as React from 'react';
import { Alert, Box, Button, Chip, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { alcancesDeDireccion, type AlcanceAsignado } from '../../../lib/api';
import { nivelLegible } from '../../../lib/formato';
import { useAviso } from '../../../components/ui';

/**
 * Qué parte del plantel ve una dirección (decisión de Adam, 05-12-2026, a): su nivel o su carrera.
 *
 * Rectoría y administración ven todo; **una dirección sin nivel ni carrera asignados no ve ningún dato
 * de alumnos** (falla cerrado) y recibe «pide a administración que te asigne un nivel o carrera».
 * Aquí es donde administración se lo asigna. Quitar una asignación la termina hoy, no la borra.
 */

const NIVELES = ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'] as const;

export function AlcanceDeDireccion({ tenantId, usuarioId }: { tenantId: string; usuarioId: string }) {
  const aviso = useAviso();
  const [filas, setFilas] = React.useState<AlcanceAsignado[] | null>(null);
  const [carreras, setCarreras] = React.useState<Array<{ id: string; nombre: string; clave: string }>>([]);
  const [cargaFallo, setCargaFallo] = React.useState(false);
  const [ocupado, setOcupado] = React.useState(false);
  const [tipo, setTipo] = React.useState<'NIVEL' | 'CARRERA'>('NIVEL');
  const [valor, setValor] = React.useState('');

  const cargar = React.useCallback(async () => {
    try {
      const [a, p] = await Promise.all([
        alcancesDeDireccion.listar(tenantId),
        alcancesDeDireccion.programas(tenantId).catch(() => []),
      ]);
      setFilas(a.filter((x) => x.usuarioId === usuarioId && x.papel !== 'TITULAR_GRUPO'));
      setCarreras(p.filter((c) => c.activo));
      setCargaFallo(false);
    } catch (e) {
      setCargaFallo(true);
      aviso.desdeError(e);
    }
  }, [tenantId, usuarioId, aviso]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const yaTiene = (a: AlcanceAsignado) => (a.papel === 'COORDINADOR_NIVEL' ? a.nivel : a.programa?.id);
  const opciones =
    tipo === 'NIVEL'
      ? NIVELES.filter((n) => !filas?.some((a) => yaTiene(a) === n)).map((n) => ({ valor: n, texto: nivelLegible(n) }))
      : carreras
          .filter((c) => !filas?.some((a) => yaTiene(a) === c.id))
          .map((c) => ({ valor: c.id, texto: `${c.nombre} (${c.clave})` }));

  async function agregar() {
    if (!valor) return;
    setOcupado(true);
    try {
      await alcancesDeDireccion.asignar(
        tenantId,
        tipo === 'NIVEL'
          ? { usuarioId, papel: 'COORDINADOR_NIVEL', nivel: valor }
          : { usuarioId, papel: 'COORDINADOR_PROGRAMA', programaId: valor },
      );
      setValor('');
      aviso.exito(tipo === 'NIVEL' ? 'Nivel asignado. Lo ve desde su siguiente petición.' : 'Carrera asignada. La ve desde su siguiente petición.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  async function quitar(a: AlcanceAsignado) {
    setOcupado(true);
    try {
      await alcancesDeDireccion.terminar(tenantId, a.id);
      aviso.exito('Asignación terminada. Deja de ver ese nivel o carrera en su siguiente petición.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Box>
      <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
        Nivel o carrera que ve
      </Typography>
      {filas && filas.length === 0 && !cargaFallo ? (
        <Alert severity="warning" sx={{ my: 1 }}>
          Sin nivel ni carrera asignada, esta dirección no ve ningún dato de alumnos y le sale «pide a
          administración que te asigne un nivel o carrera».
        </Alert>
      ) : null}
      {cargaFallo ? (
        <Alert severity="error" sx={{ my: 1 }}>
          No se pudo leer lo que ya tiene asignado.
        </Alert>
      ) : null}
      <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} sx={{ my: 1 }} aria-label="Lo que ve esta dirección">
        {(filas ?? []).map((a) => (
          <Chip
            key={a.id}
            label={a.papel === 'COORDINADOR_NIVEL' ? nivelLegible(a.nivel ?? '') : `Carrera: ${a.programa?.nombre ?? '—'}`}
            onDelete={ocupado ? undefined : () => void quitar(a)}
            deleteIcon={<span aria-label={`Quitar ${a.nivel ?? a.programa?.nombre ?? 'asignación'}`}>×</span>}
          />
        ))}
      </Stack>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <TextField
          select
          size="small"
          label="Es de"
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value as 'NIVEL' | 'CARRERA');
            setValor('');
          }}
          sx={{ minWidth: 130 }}
        >
          <MenuItem value="NIVEL">Un nivel</MenuItem>
          <MenuItem value="CARRERA" disabled={carreras.length === 0}>
            Una carrera
          </MenuItem>
        </TextField>
        <TextField
          select
          size="small"
          label={tipo === 'NIVEL' ? 'Nivel' : 'Carrera'}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          fullWidth
          disabled={opciones.length === 0}
          helperText={opciones.length === 0 ? 'Ya tiene todo lo que se puede asignar aquí.' : undefined}
        >
          {opciones.map((o) => (
            <MenuItem key={o.valor} value={o.valor}>
              {o.texto}
            </MenuItem>
          ))}
        </TextField>
        <Button variant="outlined" disabled={!valor || ocupado} onClick={() => void agregar()} sx={{ minHeight: 40, whiteSpace: 'nowrap' }}>
          Agregar
        </Button>
      </Stack>
    </Box>
  );
}
