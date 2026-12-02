'use client';

import * as React from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Divider,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PointOfSaleIcon from '@mui/icons-material/PointOfSaleOutlined';

import { Cargando, EstadoError, EstadoVacio, Seccion, useAviso } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import {
  colegiaturas,
  type CargoColegioAdmin,
  type EstadoDeCuentaColegio,
  type MedioEnCaja,
} from '../../../lib/api';
import { pesos } from '../../../lib/formato';
import { DialogoRecibo, MarcasCargo, fechaCorta } from './comun';

/* ══════════════════════════════════════════════════════════════════════════
   CAJA — cobrar en ventanilla

   La cajera tiene a alguien enfrente. Tres pasos, sin desplazarse:
     1. ¿Quién?        ← buscar al alumno entre los que deben
     2. ¿Qué paga?     ← sus cargos con el total de hoy (beca y recargo ya
                          calculados por el servidor)
     3. ¿Con qué?      ← efectivo (con cambio), transferencia o terminal
   Al registrar sale el folio y el recibo para imprimir.
   ══════════════════════════════════════════════════════════════════════════ */

interface Deudor {
  alumnoId: string;
  nombre: string;
  grupo: string | null;
  centavos: number;
}

export function VistaCaja() {
  const yo = useUsuario();
  const aviso = useAviso();
  const tenantId = yo?.tenantId ?? null;
  const [deudores, setDeudores] = React.useState<Deudor[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [alumno, setAlumno] = React.useState<Deudor | null>(null);
  const [cuenta, setCuenta] = React.useState<EstadoDeCuentaColegio | null>(null);
  const [elegidos, setElegidos] = React.useState<Set<string>>(new Set());
  const [medio, setMedio] = React.useState<MedioEnCaja>('EFECTIVO');
  const [referencia, setReferencia] = React.useState('');
  const [recibido, setRecibido] = React.useState('');
  const [registrando, setRegistrando] = React.useState(false);
  const [recibo, setRecibo] = React.useState<string | null>(null);

  const cargarDeudores = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      const cargos: CargoColegioAdmin[] = await colegiaturas.cargos(tenantId, {
        estado: 'PENDIENTE',
      });
      const mapa = new Map<string, Deudor>();
      for (const c of cargos) {
        const d = mapa.get(c.alumnoId) ?? {
          alumnoId: c.alumnoId,
          nombre: c.alumnoNombre ?? 'Alumno',
          grupo: c.grupo,
          centavos: 0,
        };
        d.centavos += c.desglose?.totalCentavos ?? c.montoCentavos - c.descuentoCentavos;
        mapa.set(c.alumnoId, d);
      }
      setDeudores([...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')));
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);
  React.useEffect(() => {
    void cargarDeudores();
  }, [cargarDeudores]);

  const cargarCuenta = React.useCallback(
    async (alumnoId: string) => {
      if (!tenantId) return;
      setCuenta(null);
      try {
        const c = await colegiaturas.estadoDeCuenta(tenantId, alumnoId);
        setCuenta(c);
        setElegidos(
          new Set(c.hijos.flatMap((h) => h.pendientes.filter((p) => p.vencido).map((p) => p.id))),
        );
      } catch (e) {
        aviso.desdeError(e);
      }
    },
    [tenantId, aviso],
  );

  const pendientes = cuenta?.hijos.flatMap((h) => h.pendientes) ?? [];
  const total = pendientes
    .filter((p) => elegidos.has(p.id))
    .reduce((s, p) => s + p.totalCentavos, 0);
  const recibidoCentavos = Math.round(Number(recibido || 0) * 100);
  const cambio = medio === 'EFECTIVO' && recibido ? recibidoCentavos - total : 0;
  const listo =
    elegidos.size > 0 &&
    (medio === 'EFECTIVO' ? !recibido || recibidoCentavos >= total : referencia.trim().length > 0);

  const registrar = async () => {
    if (!tenantId || !alumno) return;
    setRegistrando(true);
    try {
      const r = await colegiaturas.caja(tenantId, {
        cargoIds: [...elegidos],
        medio,
        referencia: referencia.trim() || undefined,
        recibidoCentavos: medio === 'EFECTIVO' && recibido ? recibidoCentavos : undefined,
      });
      aviso.exito(
        r.cambioCentavos > 0
          ? `Folio ${r.folio}. Cambio: ${pesos(r.cambioCentavos)}.`
          : `Folio ${r.folio}.`,
        'Pago registrado',
      );
      setRecibo(r.pagoId);
      setReferencia('');
      setRecibido('');
      await Promise.all([cargarCuenta(alumno.alumnoId), cargarDeudores()]);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setRegistrando(false);
    }
  };

  return (
    <Stack spacing={3}>
      {error != null && <EstadoError error={error} onReintentar={() => void cargarDeudores()} />}
      <Autocomplete
        options={deudores ?? []}
        loading={deudores === null && !error}
        value={alumno}
        onChange={(_e, v) => {
          setAlumno(v);
          if (v) void cargarCuenta(v.alumnoId);
          else setCuenta(null);
        }}
        getOptionLabel={(o) => o.nombre}
        isOptionEqualToValue={(a, b) => a.alumnoId === b.alumnoId}
        renderOption={(props, o) => (
          <li {...props} key={o.alumnoId}>
            <Stack
              direction="row"
              justifyContent="space-between"
              sx={{ width: '100%' }}
              spacing={2}
            >
              <Box>
                <Typography variant="body2">{o.nombre}</Typography>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {o.grupo ?? 'Sin grupo'}
                </Typography>
              </Box>
              <Typography variant="body2" className="ae-cifras">
                {pesos(o.centavos)}
              </Typography>
            </Stack>
          </li>
        )}
        renderInput={(p) => (
          <TextField
            {...p}
            label="Alumno que viene a pagar"
            InputLabelProps={{ ...p.InputLabelProps, shrink: true }}
            sx={{ '& .MuiInputBase-root': { minHeight: 44 } }}
          />
        )}
        noOptionsText={
          deudores?.length === 0 ? 'Nadie tiene cargos pendientes' : 'Sin coincidencias'
        }
      />

      {!alumno && deudores?.length === 0 && (
        <EstadoVacio
          icono={<PointOfSaleIcon />}
          titulo="No hay cargos pendientes"
          descripcion="Cuando dirección genere las colegiaturas del mes, los alumnos con adeudo aparecerán aquí."
        />
      )}

      {alumno && !cuenta && <Cargando etiqueta="Cargando sus cargos…" alto={160} />}

      {alumno && cuenta && (
        <>
          <Seccion titulo={`Cargos de ${alumno.nombre}`}>
            {pendientes.length === 0 ? (
              <Alert severity="success">Está al corriente.</Alert>
            ) : (
              <Paper variant="outlined">
                {pendientes.map((p, i) => (
                  <React.Fragment key={p.id}>
                    {i > 0 && <Divider />}
                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={1.5}
                      sx={{ px: 1.5, py: 1 }}
                    >
                      <Checkbox
                        checked={elegidos.has(p.id)}
                        onChange={() =>
                          setElegidos((s) => {
                            const n = new Set(s);
                            if (n.has(p.id)) n.delete(p.id);
                            else n.add(p.id);
                            return n;
                          })
                        }
                        inputProps={{ 'aria-label': `Cobrar ${p.descripcion}` }}
                      />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600}>
                          {p.descripcion}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                          Vence {fechaCorta(p.venceEn)}
                        </Typography>
                        <MarcasCargo
                          vencido={p.vencido}
                          recargoCentavos={p.recargoCentavos}
                          descuentoCentavos={p.descuentoCentavos}
                        />
                      </Box>
                      <Typography variant="body2" className="ae-cifras">
                        {pesos(p.totalCentavos)}
                      </Typography>
                    </Stack>
                  </React.Fragment>
                ))}
              </Paper>
            )}
          </Seccion>

          {pendientes.length > 0 && (
            <Paper variant="outlined" sx={{ p: 2, borderRadius: '14px' }}>
              <Stack spacing={2}>
                <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                  <Typography variant="subtitle1">Total a cobrar</Typography>
                  <Typography variant="h5" component="p" className="ae-cifras">
                    {pesos(total)}
                  </Typography>
                </Stack>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    select
                    label="Cómo paga"
                    value={medio}
                    onChange={(e) => setMedio(e.target.value as MedioEnCaja)}
                    sx={{ minWidth: 200 }}
                  >
                    <MenuItem value="EFECTIVO">Efectivo</MenuItem>
                    <MenuItem value="TRANSFERENCIA">Transferencia</MenuItem>
                    <MenuItem value="TERMINAL">Terminal (tarjeta)</MenuItem>
                  </TextField>
                  {medio === 'EFECTIVO' ? (
                    <TextField
                      label="Recibido ($)"
                      type="number"
                      value={recibido}
                      onChange={(e) => setRecibido(e.target.value)}
                      helperText={
                        recibido
                          ? cambio >= 0
                            ? `Cambio: ${pesos(cambio)}`
                            : `Faltan ${pesos(-cambio)}`
                          : 'Opcional: para calcular el cambio'
                      }
                      error={Boolean(recibido) && cambio < 0}
                      inputProps={{ min: 0, step: 0.5, inputMode: 'decimal' }}
                    />
                  ) : (
                    <TextField
                      label={
                        medio === 'TRANSFERENCIA' ? 'Clave de rastreo' : 'Número de autorización'
                      }
                      value={referencia}
                      onChange={(e) => setReferencia(e.target.value)}
                      required
                      fullWidth
                    />
                  )}
                </Stack>
                <Box>
                  <Button
                    variant="contained"
                    onClick={() => void registrar()}
                    disabled={!listo || registrando}
                    sx={{ minHeight: { xs: 44, sm: 36 } }}
                  >
                    {registrando ? 'Registrando…' : `Registrar pago de ${pesos(total)}`}
                  </Button>
                </Box>
              </Stack>
            </Paper>
          )}
        </>
      )}

      {recibo && tenantId && (
        <DialogoRecibo tenantId={tenantId} pagoId={recibo} onCerrar={() => setRecibo(null)} />
      )}
    </Stack>
  );
}
