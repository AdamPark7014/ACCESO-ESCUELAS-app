'use client';

import * as React from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { JornadaEscolar } from '@escuela/dominio';

import type { CambioDeJornada } from '../../../../lib/api';
import { hhmmLegible } from '../../../../lib/reloj';
import { nombreDeNivel } from '../../../../lib/jornada';

/**
 * El formulario de la jornada de un nivel.
 *
 * ── Por qué valida en el navegador algo que el servidor ya valida ──
 *
 * No para «ahorrar» la petición: para poder decir QUÉ está mal mientras se
 * escribe. Las tres reglas son las de `jornada.service.ts` —formato de 24 h
 * con cero a la izquierda, la ventana no puede estar invertida, y el
 * anti-passback va de 0 a 720 minutos enteros— y están copiadas a propósito,
 * con su origen anotado. Si el servidor cambia una, esto se queda corto y el
 * 400 sigue apareciendo: la autoridad no se ha movido de sitio.
 *
 * La ventana invertida merece la copia ella sola. Guardar `entradaHasta`
 * anterior a `entradaDesde` convierte a **todo el nivel en retardo**, y es un
 * error que nadie descubre hasta el boletín de puntualidad del mes siguiente.
 *
 * ── El teclado ──
 *
 * El diálogo es un `<form>` de verdad (`PaperProps.component`), así que Enter
 * guarda y Esc cierra sin que haya que cablear nada. El primer campo recibe el
 * foco al abrir y el orden de tabulación es el de lectura: apertura, límite,
 * anti-passback, Cancelar, Guardar.
 */

/** Espejo de `HHMM` en `jornada.dominio.ts`: «07:30» sí, «7:30» no. */
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

const minutos = (hhmm: string): number | null => {
  const m = HHMM.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Tope del servidor: 720 minutos son doce horas, media jornada larga. */
export const ANTIPASSBACK_MAXIMO = 720;

export function FormularioNivel({
  jornada,
  abierto,
  guardando,
  onCerrar,
  onGuardar,
}: {
  jornada: JornadaEscolar | null;
  abierto: boolean;
  guardando: boolean;
  onCerrar: () => void;
  onGuardar: (cambios: CambioDeJornada) => void;
}) {
  const [desde, setDesde] = React.useState('');
  const [hasta, setHasta] = React.useState('');
  const [anti, setAnti] = React.useState('0');
  const [tocado, setTocado] = React.useState(false);

  // Al abrir, el formulario parte SIEMPRE del valor vigente, incluso cuando
  // ese valor es el de fábrica: así se ve qué se está cambiando, y guardar sin
  // tocar nada convierte «horas de fábrica» en «horas revisadas por el
  // colegio», que es una decisión legítima y visible.
  React.useEffect(() => {
    if (!abierto || !jornada) return;
    setDesde(jornada.entradaDesde);
    setHasta(jornada.entradaHasta);
    setAnti(String(jornada.antiPassbackMin));
    setTocado(false);
  }, [abierto, jornada]);

  const minDesde = minutos(desde);
  const minHasta = minutos(hasta);
  const antiNum = Number(anti);

  const errorDesde = minDesde === null ? 'Escribe una hora válida, en formato de 24 h.' : null;
  const errorHasta =
    minHasta === null
      ? 'Escribe una hora válida, en formato de 24 h.'
      : minDesde !== null && minHasta < minDesde
        ? 'La hora límite no puede ser anterior a la de apertura: dejaría a todo el nivel en retardo.'
        : null;
  const errorAnti =
    !Number.isInteger(antiNum) || antiNum < 0 || antiNum > ANTIPASSBACK_MAXIMO
      ? `Minutos enteros, de 0 (apagado) a ${ANTIPASSBACK_MAXIMO}.`
      : null;

  const hayError = Boolean(errorDesde || errorHasta || errorAnti);

  const cambiaElAnti = jornada !== null && antiNum !== jornada.antiPassbackMin;
  const enciendeElAnti = cambiaElAnti && antiNum > 0 && jornada?.antiPassbackMin === 0;

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (hayError || !jornada) return;
    onGuardar({ entradaDesde: desde, entradaHasta: hasta, antiPassbackMin: antiNum });
  }

  return (
    <Dialog
      open={abierto && jornada !== null}
      onClose={onCerrar}
      fullWidth
      maxWidth="sm"
      aria-labelledby="jornada-nivel-titulo"
      aria-describedby="jornada-nivel-descripcion"
      PaperProps={{ component: 'form', onSubmit: enviar }}
    >
      <DialogTitle id="jornada-nivel-titulo">
        Jornada de {jornada ? nombreDeNivel(jornada.nivel) : ''}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <DialogContentText id="jornada-nivel-descripcion" component="div">
            A partir de la hora límite, la entrada de este nivel cuenta como retardo. El alumno
            pasa igual —el torniquete no se cierra por llegar tarde— pero el paso queda registrado
            como retardo. <strong>Solo afecta a los pasos de aquí en adelante</strong>: los
            marcajes que ya tienen veredicto no cambian hasta que se reclasifiquen a mano.
          </DialogContentText>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              autoFocus
              type="time"
              label="La entrada abre a las"
              fullWidth
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              onBlur={() => setTocado(true)}
              error={tocado && Boolean(errorDesde)}
              helperText={
                tocado && errorDesde ? errorDesde : 'Informativa: nadie llega tarde por venir antes.'
              }
              InputLabelProps={{ shrink: true }}
              inputProps={{ step: 60 }}
            />
            <TextField
              type="time"
              label="Y cierra a las"
              fullWidth
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              onBlur={() => setTocado(true)}
              error={tocado && Boolean(errorHasta)}
              helperText={
                tocado && errorHasta
                  ? errorHasta
                  : minHasta !== null
                    ? `Desde las ${hhmmLegible(hasta)}, retardo.`
                    : 'A partir de esta hora, retardo.'
              }
              InputLabelProps={{ shrink: true }}
              inputProps={{ step: 60 }}
            />
          </Stack>

          <TextField
            type="number"
            label="Anti-passback (minutos)"
            value={anti}
            onChange={(e) => setAnti(e.target.value)}
            onBlur={() => setTocado(true)}
            error={tocado && Boolean(errorAnti)}
            helperText={
              tocado && errorAnti
                ? errorAnti
                : antiNum === 0
                  ? 'En 0 está apagado: cada paso del torniquete se cuenta.'
                  : `Dos pasos del mismo alumno en el mismo sentido con menos de ${antiNum} min de diferencia: el segundo no se cuenta.`
            }
            inputProps={{ min: 0, max: ANTIPASSBACK_MAXIMO, step: 1, inputMode: 'numeric' }}
            sx={{ maxWidth: { sm: 260 } }}
          />

          {/* La explicación en cristiano que pide el encargo. Va siempre, no
              solo al encenderlo: quien abre este formulario para cambiar una
              hora se encuentra un campo con un nombre en inglés técnico y
              tiene derecho a saber qué es antes de tocarlo. */}
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
            <strong>Qué es el anti-passback.</strong> Es el respaldo lógico del que ya hace el
            torniquete: evita que el mismo niño cuente dos veces si vuelve a pasar el rostro al
            poco rato —porque el molinete no giró, porque salió a recibir algo y volvió a entrar—.
            No abre ni cierra ninguna puerta: el niño pasa igual, lo único que cambia es si ese
            paso se cuenta como una entrada nueva.
          </Typography>

          {enciendeElAnti && (
            <Alert severity="warning">
              Encenderlo cambia las cuentas de presentes. Los segundos pasos dentro de la ventana
              dejan de contarse como entradas nuevas a partir de ahora, y el histórico solo cambia
              si se reclasifica.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} disabled={guardando}>
          Cancelar
        </Button>
        <Button type="submit" variant="contained" disabled={guardando || (tocado && hayError)}>
          {guardando ? 'Guardando…' : 'Guardar la jornada'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
