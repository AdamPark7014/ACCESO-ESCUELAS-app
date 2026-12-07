'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  calendarioDelPlan,
  cargosQueTocan,
  ejemploFamilia,
  type NivelEscolar,
  type PlanCobroDatos,
} from '@escuela/dominio';

import { Cargando, EstadoVacio, useAviso } from '../../../components/ui';
import { pesos } from '../../../lib/formato';
import {
  planCobro,
  type CargosQueFaltan,
  type PlanDeCobroWeb,
  type PlanesDeCobro,
  type RecargoModoWeb,
} from '../../../lib/api-asistente';
import {
  MESES_DEL_ANIO,
  NOMBRE_NIVEL,
  centavosDeTexto,
  fechaDeVencimiento,
  mesDelPeriodo,
  textoDePesos,
} from './_piezas/asistente';

/** Lo que se edita: los pesos como texto (como los escribe la escuela) y lo demás como número. */
interface Formulario {
  inscripcion: string;
  inscripcionVence: string;
  colegiaturas: number;
  colegiatura: string;
  diaVencimiento: number;
  mesInicio: number;
  recargoModo: RecargoModoWeb;
  recargo: string;
  recargoDiasGracia: number;
  prontoPago: string;
  prontoPagoDias: number;
}

const porcentaje = (bps: number) => (bps ? String(bps / 100) : '');
const bpsDeTexto = (t: string): number | null => {
  const v = t.replace(/[\s%]/g, '');
  if (v === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
};

function formularioDe(p: PlanDeCobroWeb): Formulario {
  return {
    inscripcion: textoDePesos(p.inscripcionCentavos),
    inscripcionVence: p.inscripcionVence ?? '',
    colegiaturas: p.colegiaturas,
    colegiatura: textoDePesos(p.colegiaturaCentavos),
    diaVencimiento: p.diaVencimiento,
    mesInicio: p.mesInicio,
    recargoModo: p.recargoModo,
    recargo: p.recargoModo === 'PORCENTAJE' ? porcentaje(p.recargoValor) : textoDePesos(p.recargoValor),
    recargoDiasGracia: p.recargoDiasGracia,
    prontoPago: porcentaje(p.prontoPagoBps),
    prontoPagoDias: p.prontoPagoDias,
  };
}

/** Del formulario al plan; `null` si algún campo de pesos o porcentaje no se puede leer. */
function planDe(f: Formulario): PlanCobroDatos | null {
  const inscripcion = centavosDeTexto(f.inscripcion);
  const colegiatura = centavosDeTexto(f.colegiatura);
  const recargo = f.recargoModo === 'PORCENTAJE' ? bpsDeTexto(f.recargo) : centavosDeTexto(f.recargo);
  const pronto = bpsDeTexto(f.prontoPago);
  if (inscripcion === null || colegiatura === null || recargo === null || pronto === null) return null;
  return {
    inscripcionCentavos: inscripcion,
    inscripcionVence: f.inscripcionVence || null,
    colegiaturas: f.colegiaturas,
    colegiaturaCentavos: colegiatura,
    diaVencimiento: f.diaVencimiento,
    mesInicio: f.mesInicio,
    recargoModo: f.recargoModo,
    recargoValor: f.recargoModo === 'NINGUNO' ? 0 : recargo,
    recargoDiasGracia: f.recargoDiasGracia,
    prontoPagoBps: pronto,
    prontoPagoDias: pronto > 0 ? f.prontoPagoDias : 0,
  };
}

const entero = (v: string, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(Number(v) || min)));

/** Paso 5: el plan de cobro de cada nivel. De él nacen los cargos de cada alumno al inscribirlo en un grupo. */
export function PasoCobro({
  tenantId,
  alCambiar,
  alSeguir,
}: {
  tenantId: string;
  alCambiar: () => void;
  alSeguir: () => void;
}) {
  const aviso = useAviso();
  const [datos, setDatos] = React.useState<PlanesDeCobro | null>(null);
  const [nivel, setNivel] = React.useState<NivelEscolar | null>(null);
  const [form, setForm] = React.useState<Formulario | null>(null);
  const [deNivel, setDeNivel] = React.useState<NivelEscolar | null>(null);
  const [sucio, setSucio] = React.useState(false);
  const [ocupado, setOcupado] = React.useState(false);
  const [faltan, setFaltan] = React.useState<CargosQueFaltan | null>(null);

  const cargar = React.useCallback(async () => {
    try {
      const d = await planCobro.planes(tenantId);
      setDatos(d);
      setNivel((n) => {
        if (n && d.planes.some((p) => p.nivel === n)) return n;
        // Se abre el nivel con más alumnos: es el plan que la dirección viene a revisar.
        const masAlumnos = [...d.planes].sort((a, b) => b.alumnosActivos - a.alumnosActivos)[0];
        return masAlumnos?.nivel ?? null;
      });
    } catch (e) {
      aviso.desdeError(e);
      setDatos({ ciclo: { id: '', nombre: '', inicia: '' }, planes: [] });
    }
  }, [tenantId, aviso]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const plan = datos?.planes.find((p) => p.nivel === nivel) ?? null;
  React.useEffect(() => {
    setForm(plan ? formularioDe(plan) : null);
    setSucio(false);
    setDeNivel(nivel);
  }, [plan, nivel]);

  const editado = form ? planDe(form) : null;
  const calendario = editado && datos ? calendarioDelPlan(editado, datos.ciclo.inicia) : [];
  // Lo que ya pasó no se le cobra a quien entra hoy: se marca para que la dirección vea qué nace con cada alta.
  const hoy = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
  const tocanHoy = new Set(cargosQueTocan(calendario, hoy).map((c) => `${c.tipo}-${c.periodo}`));

  if (!datos || (datos.planes.length > 0 && (deNivel !== nivel || !form)))
    return <Cargando etiqueta="Leyendo el plan de cobro…" alto={240} />;
  if (!datos.planes.length || !nivel || !form || !plan) {
    return (
      <EstadoVacio
        titulo="Primero la estructura"
        descripcion="El plan de cobro es por nivel: crea los niveles y sus grupos en el primer paso."
      />
    );
  }

  const cambiar = (c: Partial<Formulario>) => {
    setForm((f) => (f ? { ...f, ...c } : f));
    setSucio(true);
  };
  const nombreNivel = NOMBRE_NIVEL[nivel].toLowerCase();
  const ejemplo = editado ? ejemploFamilia(editado, 2) : null;

  const guardar = async () => {
    if (!editado) {
      aviso.aviso('Revisa los montos: van en pesos, con hasta dos decimales.');
      return;
    }
    setOcupado(true);
    try {
      await planCobro.guardar(tenantId, plan.id, editado as Partial<PlanDeCobroWeb>);
      aviso.exito(`Plan de ${nombreNivel} guardado. Los alumnos que inscribas desde hoy ya nacen con sus cargos.`);
      setFaltan(null);
      alCambiar();
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const revisarFaltantes = async (confirmar: boolean) => {
    setOcupado(true);
    try {
      const r = await planCobro.faltantes(tenantId, confirmar);
      setFaltan(r);
      if (confirmar) {
        aviso.exito(`${r.creados} cargos generados para ${r.alumnos} alumnos.`);
        alCambiar();
      }
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const campoPesos = (etiqueta: string, valor: string, alEscribir: (v: string) => void, ayuda?: string) => (
    <TextField
      size="small"
      label={etiqueta}
      value={valor}
      onChange={(e) => alEscribir(e.target.value)}
      error={centavosDeTexto(valor) === null}
      helperText={centavosDeTexto(valor) === null ? 'En pesos, con hasta dos decimales.' : ayuda}
      placeholder="0"
      inputProps={{ inputMode: 'decimal', autoComplete: 'off' }}
      InputProps={{
        startAdornment: <InputAdornment position="start">$</InputAdornment>,
      }}
    />
  );

  const rejilla = {
    display: 'grid',
    gap: 2,
    gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
  } as const;

  return (
    <Stack spacing={2}>
      {datos.planes.length > 1 && (
        <ToggleButtonGroup
          exclusive
          size="small"
          value={nivel}
          onChange={(_e, v: NivelEscolar | null) => v && setNivel(v)}
          aria-label="Nivel"
          sx={{ flexWrap: 'wrap' }}
        >
          {datos.planes.map((p) => (
            <ToggleButton
              key={p.nivel}
              value={p.nivel}
              sx={{
                minHeight: { xs: 44, md: 36 },
                px: 2,
                '@media (pointer: coarse)': { minHeight: 44 },
              }}
            >
              {NOMBRE_NIVEL[p.nivel]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 720 }}>
        Ciclo vigente: <strong>{datos.ciclo.nombre}</strong>. Al inscribir a un alumno en un grupo nacen su inscripción
        y sus colegiaturas con este plan; nadie captura cargos a mano. Cambiar un monto aplica a los cargos que se
        generen después.
      </Typography>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          alignItems: 'start',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px' },
          // En escritorio la columna del ejemplo y el calendario baja junto al plan y a los alumnos que ya estaban:
          // sin esto quedaba un hueco de 380 px bajo el plan (revisión a ojo, 07-12-2026). En el teléfono, en orden.
          gridTemplateAreas: {
            xs: '"plan" "lado" "faltan"',
            lg: '"plan lado" "faltan lado"',
          },
          gridTemplateRows: { lg: 'auto 1fr' },
        }}
      >
        <Card variant="outlined" sx={{ gridArea: 'plan' }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Stack spacing={2.5}>
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>
                Plan de {nombreNivel}
              </Typography>

              <Stack spacing={1.5} component="section" aria-label="Inscripción">
                <Typography variant="subtitle2" component="h3">
                  Inscripción
                </Typography>
                <Box sx={rejilla}>
                  {campoPesos('Monto', form.inscripcion, (v) => cambiar({ inscripcion: v }))}
                  <TextField
                    size="small"
                    type="date"
                    label="Vence"
                    value={form.inscripcionVence}
                    onChange={(e) => cambiar({ inscripcionVence: e.target.value })}
                    InputLabelProps={{ shrink: true }}
                    helperText={form.inscripcionVence ? undefined : `Vacío: el día que empieza el ciclo.`}
                  />
                </Box>
              </Stack>

              <Stack spacing={1.5} component="section" aria-label="Colegiaturas">
                <Stack direction="row" alignItems="center" spacing={2} useFlexGap flexWrap="wrap">
                  <Typography variant="subtitle2" component="h3" sx={{ flex: 1 }}>
                    Colegiaturas
                  </Typography>
                  <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={form.colegiaturas === 12 ? 12 : form.colegiaturas === 10 ? 10 : null}
                    onChange={(_e, v: number | null) => v && cambiar({ colegiaturas: v })}
                    aria-label="Número de colegiaturas"
                  >
                    {[10, 12].map((n) => (
                      <ToggleButton
                        key={n}
                        value={n}
                        sx={{
                          minHeight: { xs: 44, md: 36 },
                          px: 2,
                          '@media (pointer: coarse)': { minHeight: 44 },
                        }}
                      >
                        {n} pagos
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </Stack>
                <Box sx={rejilla}>
                  {campoPesos('Monto de cada una', form.colegiatura, (v) => cambiar({ colegiatura: v }))}
                  <TextField
                    size="small"
                    select
                    label="Primera colegiatura"
                    value={form.mesInicio}
                    onChange={(e) => cambiar({ mesInicio: Number(e.target.value) })}
                  >
                    {MESES_DEL_ANIO.map((m, i) => (
                      <MenuItem key={m} value={i + 1}>
                        {m}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    size="small"
                    type="number"
                    label="Vence cada mes el día"
                    value={form.diaVencimiento}
                    onChange={(e) => cambiar({ diaVencimiento: entero(e.target.value, 1, 28) })}
                    inputProps={{ min: 1, max: 28 }}
                    helperText="Del 1 al 28, para que exista en todos los meses."
                  />
                </Box>
              </Stack>

              <Stack spacing={1.5} component="section" aria-label="Recargo y pronto pago">
                <Typography variant="subtitle2" component="h3">
                  Recargo y pronto pago
                </Typography>
                <Box sx={rejilla}>
                  <TextField
                    size="small"
                    select
                    label="Recargo por pago tardío"
                    value={form.recargoModo}
                    onChange={(e) =>
                      cambiar({
                        recargoModo: e.target.value as RecargoModoWeb,
                        recargo: '',
                      })
                    }
                  >
                    <MenuItem value="NINGUNO">Sin recargo</MenuItem>
                    <MenuItem value="FIJO">Monto fijo</MenuItem>
                    <MenuItem value="PORCENTAJE">Porcentaje</MenuItem>
                  </TextField>
                  {form.recargoModo === 'FIJO' && campoPesos('Recargo', form.recargo, (v) => cambiar({ recargo: v }))}
                  {form.recargoModo === 'PORCENTAJE' && (
                    <TextField
                      size="small"
                      label="Recargo"
                      value={form.recargo}
                      onChange={(e) => cambiar({ recargo: e.target.value })}
                      error={bpsDeTexto(form.recargo) === null}
                      inputProps={{ inputMode: 'decimal', autoComplete: 'off' }}
                      InputProps={{
                        endAdornment: <InputAdornment position="end">%</InputAdornment>,
                      }}
                    />
                  )}
                  {form.recargoModo !== 'NINGUNO' && (
                    <TextField
                      size="small"
                      type="number"
                      label="Días de gracia"
                      value={form.recargoDiasGracia}
                      onChange={(e) =>
                        cambiar({
                          recargoDiasGracia: entero(e.target.value, 0, 60),
                        })
                      }
                      inputProps={{ min: 0, max: 60 }}
                    />
                  )}
                  <TextField
                    size="small"
                    label="Descuento por pronto pago"
                    value={form.prontoPago}
                    placeholder="0"
                    onChange={(e) =>
                      cambiar({
                        prontoPago: e.target.value,
                        prontoPagoDias: form.prontoPagoDias || 5,
                      })
                    }
                    error={bpsDeTexto(form.prontoPago) === null}
                    inputProps={{ inputMode: 'decimal', autoComplete: 'off' }}
                    InputProps={{
                      endAdornment: <InputAdornment position="end">%</InputAdornment>,
                    }}
                    helperText="Solo en colegiaturas. Vacío: sin descuento."
                  />
                  {(bpsDeTexto(form.prontoPago) ?? 0) > 0 && (
                    <TextField
                      size="small"
                      type="number"
                      label="Si paga con días de anticipación"
                      value={form.prontoPagoDias}
                      onChange={(e) =>
                        cambiar({
                          prontoPagoDias: entero(e.target.value, 1, 60),
                        })
                      }
                      inputProps={{ min: 1, max: 60 }}
                    />
                  )}
                </Box>
              </Stack>
            </Stack>
          </CardContent>
        </Card>

        <Stack spacing={2} sx={{ gridArea: 'lado' }}>
          <Card variant="outlined">
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600, mb: 1 }}>
                Así le queda a una familia
              </Typography>
              {ejemplo && ejemplo.totalCicloCentavos > 0 ? (
                <Stack spacing={0.5}>
                  <Typography variant="body2">
                    Con 2 hijos en {nombreNivel} paga {pesos(ejemplo.inscripcionCentavos)} de inscripción
                    {ejemplo.colegiaturas
                      ? ` y ${pesos(ejemplo.colegiaturaMensualCentavos)} al mes en ${ejemplo.colegiaturas} colegiaturas`
                      : ''}
                    .
                  </Typography>
                  <Typography variant="h6" component="p" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {pesos(ejemplo.totalCicloCentavos)} en el ciclo
                  </Typography>
                  {ejemplo.ahorroProntoPagoCentavos > 0 && (
                    <Typography variant="body2" color="text.secondary">
                      Si siempre paga a tiempo con pronto pago, se ahorra {pesos(ejemplo.ahorroProntoPagoCentavos)}.
                    </Typography>
                  )}
                  <Typography variant="body2" color="text.secondary">
                    Precio de lista: las becas se descuentan solas en cada cargo.
                  </Typography>
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Pon el monto de la inscripción o de la colegiatura para ver cuánto paga una familia en el ciclo.
                </Typography>
              )}
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600, mb: 1 }}>
                Calendario de vencimientos
              </Typography>
              {calendario.length > tocanHoy.size && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  En gris, lo que ya venció: quien se inscribe hoy no lo paga.
                </Typography>
              )}
              {calendario.length ? (
                <Box
                  component="ol"
                  sx={{
                    listStyle: 'none',
                    m: 0,
                    p: 0,
                    '& > li + li': { borderTop: 1, borderColor: 'divider' },
                  }}
                >
                  {calendario.map((c) => {
                    const yaPaso = !tocanHoy.has(`${c.tipo}-${c.periodo}`);
                    return (
                      <Box
                        component="li"
                        key={`${c.tipo}-${c.periodo}`}
                        sx={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0, 1fr) auto',
                          columnGap: 1,
                          alignItems: 'center',
                          // Renglón de dos líneas, como lista nativa: 56 px en el teléfono, 48 en pantallas grandes.
                          minHeight: { xs: 56, md: 48 },
                          py: 0.75,
                        }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            color={yaPaso ? 'text.secondary' : 'text.primary'}
                            sx={{ fontWeight: 600 }}
                          >
                            {c.tipo === 'INSCRIPCION' ? 'Inscripción' : `${c.numero}. ${mesDelPeriodo(c.periodo)}`}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" component="p" sx={{ m: 0 }}>
                            {yaPaso
                              ? `Ya venció el ${fechaDeVencimiento(c.vence)}`
                              : `Vence el ${fechaDeVencimiento(c.vence)}`}
                          </Typography>
                        </Box>
                        <Typography
                          variant="body2"
                          color={yaPaso ? 'text.secondary' : 'text.primary'}
                          sx={{
                            fontVariantNumeric: 'tabular-nums',
                            fontWeight: 600,
                          }}
                        >
                          {pesos(c.montoCentavos)}
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Sin montos todavía: no se genera ningún cargo.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Stack>

        <Card variant="outlined" sx={{ gridArea: 'faltan' }}>
          <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
            <Stack spacing={1.5}>
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>
                Alumnos que ya estaban inscritos
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 720 }}>
                Los que se inscribieron antes de tener el plan no tienen sus cargos. Revisa cuántos faltan antes de
                generarlos; lo que ya existe no se duplica.
              </Typography>
              {faltan && (
                <Box role="status">
                  {faltan.creados === 0 ? (
                    <Typography variant="body2">
                      {faltan.confirmado ? 'Listo: ' : ''}No falta ningún cargo
                      {faltan.sinPlan ? `; ${faltan.sinPlan} alumnos están en niveles sin montos en su plan` : ''}.
                    </Typography>
                  ) : (
                    <Stack spacing={0.5}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {faltan.confirmado ? 'Se generaron' : 'Se generarían'} {faltan.creados} cargos para{' '}
                        {faltan.alumnos} alumnos
                      </Typography>
                      {faltan.porNivel.map((n) => (
                        <Typography key={n.nivel} variant="body2" color="text.secondary">
                          {NOMBRE_NIVEL[n.nivel]}: {n.alumnos} alumnos, {n.cargos} cargos, {pesos(n.totalCentavos)}
                        </Typography>
                      ))}
                    </Stack>
                  )}
                </Box>
              )}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <Button variant="outlined" onClick={() => revisarFaltantes(false)} disabled={ocupado || sucio}>
                  Revisar cargos que faltan
                </Button>
                {faltan && !faltan.confirmado && faltan.creados > 0 && (
                  <Button variant="outlined" onClick={() => revisarFaltantes(true)} disabled={ocupado || sucio}>
                    Generar {faltan.creados} cargos
                  </Button>
                )}
              </Stack>
              {sucio && (
                <Typography variant="caption" color="text.secondary">
                  Guarda el plan antes de generar los cargos que faltan.
                </Typography>
              )}
            </Stack>
          </CardContent>
        </Card>
      </Box>

      <Stack
        direction={{ xs: 'column-reverse', sm: 'row' }}
        spacing={1}
        justifyContent="flex-end"
        alignItems={{ xs: 'stretch', sm: 'center' }}
      >
        {!sucio && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mr: { sm: 'auto' }, textAlign: { xs: 'center', sm: 'left' } }}
          >
            Sin cambios por guardar en el plan de {nombreNivel}.
          </Typography>
        )}
        <Button variant="outlined" onClick={alSeguir}>
          Seguir con los alumnos
        </Button>
        <Button variant="contained" onClick={guardar} disabled={ocupado || !sucio}>
          Guardar el plan de {nombreNivel}
        </Button>
      </Stack>
    </Stack>
  );
}
