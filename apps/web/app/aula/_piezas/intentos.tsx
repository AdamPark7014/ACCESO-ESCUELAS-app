"use client";

import * as React from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import LockIcon from "@mui/icons-material/LockOutlined";

import { Cargando, EstadoError, useAviso } from "../../../components/ui";
import {
  CALIFICACION_MAXIMA,
  CALIFICACION_MINIMA,
  intentosDeTarea,
  type EntregasDeTarea,
  type IntentoDeEntrega,
  type IntentosDelAlumno,
} from "../../../lib/api";
import { fechaYHora } from "../../../lib/reloj";

/**
 * Lo que mandó un alumno, intento por intento, y dónde el maestro lo revisa.
 *
 * La bandeja de `entregas.tsx` es la lista del grupo (quién entregó, nota
 * rápida). Esto es la entrega abierta: los archivos (se bajan con la sesión,
 * porque un enlace suelto no lleva el token), el texto, la rúbrica por niveles,
 * la nota y la retroalimentación privada, y «devolver para corregir», que le
 * reabre la tarea al alumno para que mande otro intento.
 */

const MOTIVO: Record<string, string> = {
  CERRADA: "la tarea ya cerró",
  SIN_INTENTOS: "ya usó todos sus intentos",
  AUN_NO_ABRE: "la tarea todavía no abre",
};

function tamano(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function estadoLegible(i: IntentoDeEntrega): string {
  if (i.estado === "DEVUELTO") return "Devuelto para corregir";
  if (i.estado === "CALIFICADO") return `Calificado: ${i.calificacion}`;
  return "Sin calificar";
}

type Rubrica = EntregasDeTarea["rubrica"];

export function DialogoIntentos({
  tenantId,
  tareaId,
  alumno,
  rubrica,
  onCerrar,
}: {
  tenantId: string;
  tareaId: string;
  alumno: { id: string; nombre: string };
  rubrica: Rubrica;
  onCerrar: (cambio: boolean) => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down("sm"));
  const [datos, setDatos] = React.useState<IntentosDelAlumno | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [elegido, setElegido] = React.useState(0);
  const [cambio, setCambio] = React.useState(false);
  const primera = React.useRef(true);

  const cargar = React.useCallback(async () => {
    setError(null);
    try {
      const d = await intentosDeTarea.lista(tenantId, tareaId, alumno.id);
      setDatos(d);
      // Al abrir, el último intento (el que normalmente se revisa); al recargar
      // tras guardar, el mismo que el maestro tenía delante.
      // (Se decide aquí y no dentro del actualizador: React lo corre después,
      // cuando la bandera ya cambió.)
      const ultimo = Math.max(0, d.intentos.length - 1);
      if (primera.current) {
        primera.current = false;
        setElegido(ultimo);
      } else setElegido((e) => Math.min(e, ultimo));
    } catch (e) {
      setError(e);
    }
  }, [tenantId, tareaId, alumno.id]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const intento = datos?.intentos[elegido] ?? null;
  const primerNombre = alumno.nombre.split(/\s+/)[0];

  return (
    <Dialog
      open
      onClose={() => onCerrar(cambio)}
      fullScreen={telefono}
      maxWidth="md"
      fullWidth
      aria-labelledby="titulo-intentos"
    >
      <DialogTitle id="titulo-intentos" sx={{ pb: 0.5 }}>
        {alumno.nombre}
      </DialogTitle>
      <DialogContent sx={{ pt: 0 }}>
        {error != null && (
          <EstadoError error={error} onReintentar={() => void cargar()} />
        )}
        {!datos && error == null && (
          <Cargando etiqueta="Abriendo la entrega…" alto={200} />
        )}
        {datos && (
          <Stack spacing={2}>
            <Typography variant="body2" sx={{ color: "var(--ae-texto-suave)" }}>
              {resumenDePermiso(datos)}
            </Typography>
            {datos.intentos.length === 0 ? (
              <Alert severity="info">
                {primerNombre} no ha mandado nada por la plataforma. Si te la
                dio en papel, regístralo desde la lista y ponle nota ahí.
              </Alert>
            ) : (
              <>
                {datos.intentos.length > 1 && (
                  <Tabs
                    value={elegido}
                    onChange={(_e, v: number) => setElegido(v)}
                    variant="scrollable"
                    allowScrollButtonsMobile
                    aria-label="Intentos"
                  >
                    {datos.intentos.map((i, n) => (
                      <Tab key={i.id} value={n} label={`Intento ${i.numero}`} />
                    ))}
                  </Tabs>
                )}
                {intento && (
                  <RevisarIntento
                    key={intento.id}
                    tenantId={tenantId}
                    intento={intento}
                    rubrica={rubrica}
                    primerNombre={primerNombre}
                    alGuardar={async () => {
                      setCambio(true);
                      await cargar();
                    }}
                  />
                )}
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onCerrar(cambio)}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}

function resumenDePermiso(d: IntentosDelAlumno): string {
  const partes: string[] = [];
  const n = d.intentos.length;
  partes.push(
    n === 0 ? "Sin intentos" : `${n} ${n === 1 ? "intento" : "intentos"}`,
  );
  if (d.puede === null) partes.push("se entrega en papel");
  else if (d.puede.permitido) {
    partes.push(
      d.puede.restantes === null
        ? "puede mandar otro"
        : `puede mandar ${d.puede.restantes === 1 ? "uno más" : `${d.puede.restantes} más`}`,
    );
  } else
    partes.push(
      `ya no puede mandar otro: ${MOTIVO[d.puede.motivo] ?? d.puede.motivo}`,
    );
  if (d.excepcion) {
    const extra: string[] = [];
    if (d.excepcion.venceEn)
      extra.push(`prórroga al ${fechaYHora(d.excepcion.venceEn)}`);
    if (d.excepcion.intentosExtra > 0)
      extra.push(`+${d.excepcion.intentosExtra} intentos`);
    if (extra.length) partes.push(extra.join(", "));
  }
  return partes.join(" · ");
}

function RevisarIntento({
  tenantId,
  intento,
  rubrica,
  primerNombre,
  alGuardar,
}: {
  tenantId: string;
  intento: IntentoDeEntrega;
  rubrica: Rubrica;
  primerNombre: string;
  alGuardar: () => Promise<void>;
}) {
  const aviso = useAviso();
  const criterios = (rubrica?.criterios ?? []).filter(
    (c) => (c.niveles ?? []).length > 0,
  );
  const conRubrica = criterios.length > 0;
  const inicialNiveles = React.useMemo(
    () =>
      Object.fromEntries(
        intento.evaluaciones
          .filter((e) => e.nivelId)
          .map((e) => [e.criterioId, e.nivelId as string]),
      ),
    [intento.evaluaciones],
  );
  const [niveles, setNiveles] =
    React.useState<Record<string, string>>(inicialNiveles);
  const [nota, setNota] = React.useState(
    intento.calificacion === null ? "" : String(intento.calificacion),
  );
  const [texto, setTexto] = React.useState(intento.observacion ?? "");
  const [ocupado, setOcupado] = React.useState<null | "guardar" | "devolver">(
    null,
  );
  const [bajando, setBajando] = React.useState<string | null>(null);

  const nivelesCambiados = criterios.filter(
    (c) => niveles[c.id] && niveles[c.id] !== inicialNiveles[c.id],
  );
  const puntosRubrica = criterios.reduce((s, c) => {
    const n = (c.niveles ?? []).find((x) => x.id === niveles[c.id]);
    return s + (n?.puntos ?? 0);
  }, 0);
  const maxRubrica = criterios.reduce((s, c) => s + c.maxPuntos, 0);
  const faltanCriterios = criterios.filter((c) => !niveles[c.id]).length;

  const notaLimpia = nota.trim().replace(",", ".");
  const notaNum = notaLimpia === "" ? null : Number(notaLimpia);
  const notaMal =
    notaNum !== null &&
    (!Number.isFinite(notaNum) ||
      notaNum < CALIFICACION_MINIMA ||
      notaNum > CALIFICACION_MAXIMA);
  const notaCambio = notaNum !== intento.calificacion;
  const textoCambio = (texto.trim() || null) !== (intento.observacion ?? null);
  const hayCambios = nivelesCambiados.length > 0 || notaCambio || textoCambio;

  async function guardar(devolver: boolean) {
    setOcupado(devolver ? "devolver" : "guardar");
    try {
      // La rúbrica completa pone la nota en el servidor; entonces la caja de
      // nota no la pisa. Incompleta, la nota escrita a mano sí cuenta.
      let notaDeRubrica = false;
      if (nivelesCambiados.length > 0) {
        const r = await intentosDeTarea.rubrica(
          tenantId,
          intento.id,
          nivelesCambiados.map((c) => ({
            criterioId: c.id,
            nivelId: niveles[c.id],
          })),
        );
        notaDeRubrica = r.calificacion !== null;
      }
      const datos: {
        calificacion?: number | null;
        observacion?: string | null;
        devolver?: boolean;
      } = {};
      if (notaCambio && !notaDeRubrica) datos.calificacion = notaNum;
      if (textoCambio) datos.observacion = texto.trim() || null;
      if (devolver) datos.devolver = true;
      if (Object.keys(datos).length > 0)
        await intentosDeTarea.calificar(tenantId, intento.id, datos);
      aviso.exito(
        devolver
          ? `Se la devolviste a ${primerNombre}: ya puede mandar otro intento.`
          : "Revisión guardada.",
      );
      await alGuardar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function bajar(a: { id: string; nombre: string }) {
    setBajando(a.id);
    try {
      await intentosDeTarea.descargar(tenantId, a);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setBajando(null);
    }
  }

  return (
    <Stack spacing={2.5}>
      <Typography
        variant="caption"
        component="p"
        sx={{
          color: intento.tarde ? "var(--ae-aviso)" : "var(--ae-texto-suave)",
        }}
      >
        Enviado {fechaYHora(intento.enviadoEn)}
        {intento.tarde ? " · tarde" : ""} · {estadoLegible(intento)} · recibo{" "}
        <Box component="span" className="ae-cifras">
          {intento.recibo}
        </Box>
      </Typography>

      {intento.texto && (
        <Box>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 0.75 }}>
            Su respuesta
          </Typography>
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              maxHeight: 320,
              overflow: "auto",
            }}
          >
            <Typography variant="body2">{intento.texto}</Typography>
          </Paper>
        </Box>
      )}

      {intento.archivos.length > 0 && (
        <Box>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 0.75 }}>
            Archivos
          </Typography>
          <Paper
            variant="outlined"
            component="ul"
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {intento.archivos.map((a, n) => (
              <li key={a.id}>
                {n > 0 && <Divider component="div" />}
                <Stack
                  direction="row"
                  spacing={1.5}
                  alignItems="center"
                  sx={{ px: 2, py: 1 }}
                >
                  <InsertDriveFileOutlinedIcon
                    fontSize="small"
                    aria-hidden
                    sx={{ color: "var(--ae-texto-tenue)" }}
                  />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap title={a.nombre}>
                      {a.nombre}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{ color: "var(--ae-texto-suave)" }}
                    >
                      {tamano(a.bytes)}
                      {a.revision === "SIN_REVISAR"
                        ? " · sin revisión de antivirus"
                        : ""}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    startIcon={<FileDownloadOutlinedIcon />}
                    disabled={bajando !== null}
                    onClick={() => void bajar(a)}
                    aria-label={`Descargar ${a.nombre}`}
                  >
                    {bajando === a.id ? "Bajando…" : "Descargar"}
                  </Button>
                </Stack>
              </li>
            ))}
          </Paper>
        </Box>
      )}

      {conRubrica && (
        <Box>
          <Stack
            direction="row"
            alignItems="baseline"
            spacing={1}
            sx={{ mb: 0.75 }}
          >
            <Typography variant="subtitle2" component="h3" sx={{ flex: 1 }}>
              Rúbrica
            </Typography>
            <Typography
              variant="caption"
              className="ae-cifras"
              sx={{ color: "var(--ae-texto-suave)" }}
            >
              {puntosRubrica} de {maxRubrica} puntos
              {faltanCriterios > 0 ? ` · faltan ${faltanCriterios}` : ""}
            </Typography>
          </Stack>
          <Stack spacing={1.5}>
            {criterios.map((c) => (
              <Box key={c.id}>
                <Typography variant="body2" fontWeight={600} sx={{ mb: 0.5 }}>
                  {c.nombre}{" "}
                  <Box
                    component="span"
                    sx={{ fontWeight: 400, color: "var(--ae-texto-suave)" }}
                  >
                    · hasta {c.maxPuntos}
                  </Box>
                </Typography>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={niveles[c.id] ?? null}
                  onChange={(_e, v: string | null) => {
                    if (v) setNiveles((s) => ({ ...s, [c.id]: v }));
                  }}
                  aria-label={`Nivel en ${c.nombre}`}
                  sx={{
                    flexWrap: "wrap",
                    gap: 0.75,
                    "& .MuiToggleButtonGroup-grouped": {
                      border: "1px solid var(--ae-borde) !important",
                      borderRadius: "var(--ae-radio-sm) !important",
                      m: 0,
                    },
                    // El nivel elegido tiene que leerse de un vistazo: relleno de
                    // marca, no el gris casi invisible de MUI.
                    "& .MuiToggleButtonGroup-grouped.Mui-selected": {
                      bgcolor: "var(--ae-primario)",
                      color: "var(--ae-primario-contraste)",
                      borderColor: "var(--ae-primario) !important",
                      fontWeight: 700,
                      "&:hover": { bgcolor: "var(--ae-primario-oscuro)" },
                    },
                  }}
                >
                  {(c.niveles ?? []).map((n) => (
                    <ToggleButton
                      key={n.id}
                      value={n.id}
                      title={n.descripcion || undefined}
                      sx={{ textTransform: "none", px: 1.5 }}
                    >
                      {n.nombre} · {n.puntos}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Box>
            ))}
          </Stack>
        </Box>
      )}

      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        alignItems={{ sm: "flex-start" }}
      >
        <TextField
          size="small"
          label="Calificación"
          type="number"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          disabled={ocupado !== null}
          error={notaMal}
          inputProps={{ min: CALIFICACION_MINIMA, max: CALIFICACION_MAXIMA }}
          helperText={
            notaMal
              ? `De ${CALIFICACION_MINIMA} a ${CALIFICACION_MAXIMA}`
              : conRubrica
                ? "Con la rúbrica completa sale sola"
                : `Sobre ${CALIFICACION_MAXIMA}`
          }
          sx={{ width: { xs: "100%", sm: 180 }, flexShrink: 0 }}
        />
        <TextField
          size="small"
          fullWidth
          multiline
          minRows={3}
          label={`Para ${primerNombre}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          disabled={ocupado !== null}
          inputProps={{ maxLength: 1000 }}
          helperText="Solo lo ven el alumno y su familia. Para devolverla, dile qué corregir."
          InputProps={{
            startAdornment: (
              <LockIcon
                fontSize="small"
                aria-hidden
                sx={{
                  mr: 1,
                  alignSelf: "flex-start",
                  mt: 0.25,
                  color: "var(--ae-texto-tenue)",
                }}
              />
            ),
          }}
        />
      </Stack>

      <Stack
        direction={{ xs: "column-reverse", sm: "row" }}
        spacing={1}
        justifyContent="flex-end"
      >
        {intento.estado !== "DEVUELTO" && (
          <Button
            variant="outlined"
            disabled={ocupado !== null || notaMal || texto.trim() === ""}
            onClick={() => void guardar(true)}
            title={
              texto.trim() === "" ? "Escribe qué tiene que corregir" : undefined
            }
          >
            {ocupado === "devolver" ? "Devolviendo…" : "Devolver para corregir"}
          </Button>
        )}
        <Button
          variant="contained"
          disabled={ocupado !== null || notaMal || !hayCambios}
          onClick={() => void guardar(false)}
        >
          {ocupado === "guardar" ? "Guardando…" : "Guardar revisión"}
        </Button>
      </Stack>
    </Stack>
  );
}
