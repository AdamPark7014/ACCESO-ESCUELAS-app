'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Collapse,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import UndoIcon from '@mui/icons-material/UndoOutlined';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import PlayIcon from '@mui/icons-material/PlayArrowRounded';

import { useAviso, useConfirmar, type OpcionesConfirmar } from '../../../components/ui';

/* ══════════════════════════════════════════════════════════════════════════
   MIRAR ANTES DE APLICAR

   Los tres migradores del espinazo académico —derivar materias de los nombres
   de curso, crear los periodos desde las cadenas de las boletas y pasar los
   titulares a la tabla que el servidor sí lee— llevaban meses construidos, con
   su simulacro y su deshacer, **y sin un solo botón**.

   Esta tarjeta es la forma que tienen los tres de salir a la pantalla, y
   impone la regla que hace que un migrador sea seguro:

   **No se puede aplicar lo que no se ha mirado.** El botón de aplicar nace
   deshabilitado y solo se enciende cuando la vista previa ha vuelto del
   servidor. No es una molestia de más: `derivar-de-cursos` crea materias y
   reescribe `Curso.materiaId` de 39 cursos de un tirón, y quien lo pulsa tiene
   que haber podido leer antes cuántas y cuáles.

   Deshacer está siempre a mano, y a la vista, porque los tres son reversibles
   por construcción: ninguno toca el dato viejo del que salió.
   ══════════════════════════════════════════════════════════════════════════ */

export interface PropsMigrador<T> {
  titulo: string;
  /** Qué hace, en una frase que entienda un director. */
  queHace: React.ReactNode;
  /** Por qué se puede deshacer. Es lo que quita el miedo a pulsar. */
  reversible: React.ReactNode;
  /** Trae la vista previa del servidor. **No escribe nada.** */
  cargarPrevia: () => Promise<T>;
  /** Cómo se enseña esa vista previa. Con cifras, no con un «se hará algo». */
  pintarPrevia: (previa: T) => React.ReactNode;
  /** Qué se pregunta antes de aplicar. Recibe la previa para poder citar cifras. */
  confirmacionAplicar: (previa: T) => OpcionesConfirmar;
  /** Escribe. Devuelve la frase de éxito, ya redactada con las cifras reales. */
  aplicar: () => Promise<string>;
  confirmacionDeshacer: OpcionesConfirmar;
  deshacer: () => Promise<string>;
  /** Se llama después de escribir, para que la pantalla vuelva a medirse. */
  onCambio: () => void | Promise<void>;
  /** Motivo por el que hoy no se puede correr. `undefined` = se puede. */
  impedido?: string;
  /**
   * Ajustes del migrador, si los tiene. Van ANTES de los botones y no después:
   * un interruptor que cambia lo que va a escribir tiene que verse mientras se
   * decide, no debajo del resultado.
   */
  opciones?: React.ReactNode;
}

export function Migrador<T>({
  titulo,
  queHace,
  reversible,
  cargarPrevia,
  pintarPrevia,
  confirmacionAplicar,
  aplicar,
  confirmacionDeshacer,
  deshacer,
  onCambio,
  impedido,
  opciones,
}: PropsMigrador<T>) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const [previa, setPrevia] = React.useState<T | null>(null);
  const [ocupado, setOcupado] = React.useState<'previa' | 'aplicar' | 'deshacer' | null>(null);

  async function verPrevia() {
    setOcupado('previa');
    try {
      setPrevia(await cargarPrevia());
    } catch (e) {
      setPrevia(null);
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function correr() {
    // No debería poder llegar aquí sin previa —el botón está deshabilitado—,
    // pero si llegara, no se escribe: la barandilla vive en los dos sitios.
    if (previa === null) return;
    const r = await confirmar(confirmacionAplicar(previa));
    if (!r.confirmado) return;

    setOcupado('aplicar');
    try {
      aviso.exito(await aplicar());
      // La previa envejece en cuanto se escribe: dejarla puesta invitaría a
      // volver a pulsar sobre unas cifras que ya no son las de la base.
      setPrevia(null);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function revertir() {
    const r = await confirmar(confirmacionDeshacer);
    if (!r.confirmado) return;

    setOcupado('deshacer');
    try {
      aviso.exito(await deshacer());
      setPrevia(null);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  const trabajando = ocupado !== null;

  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={1.5}>
          <Box>
            <Typography variant="h6" component="h3">
              {titulo}
            </Typography>
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
              {queHace}
            </Typography>
          </Box>

          {opciones}

          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<VisibilityIcon />}
              onClick={() => void verPrevia()}
              disabled={trabajando}
            >
              {ocupado === 'previa' ? 'Mirando…' : previa ? 'Volver a mirar' : 'Ver qué pasaría'}
            </Button>

            {/* El `span` deja que el tooltip salga con el botón apagado: si no,
                no hay dónde posar el ratón y el motivo se queda sin explicar. */}
            <Tooltip
              title={
                impedido ??
                (previa === null
                  ? 'Primero mira qué pasaría. Esto escribe en la base y no se aplica a ciegas.'
                  : '')
              }
            >
              <span>
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<PlayIcon />}
                  onClick={() => void correr()}
                  disabled={trabajando || previa === null || impedido !== undefined}
                >
                  {ocupado === 'aplicar' ? 'Aplicando…' : 'Aplicar'}
                </Button>
              </span>
            </Tooltip>

            <Tooltip title={impedido ?? ''}>
              <span>
                <Button
                  size="small"
                  color="error"
                  startIcon={<UndoIcon />}
                  onClick={() => void revertir()}
                  disabled={trabajando || impedido !== undefined}
                >
                  {ocupado === 'deshacer' ? 'Deshaciendo…' : 'Deshacer'}
                </Button>
              </span>
            </Tooltip>
          </Stack>

          <Collapse in={previa !== null} unmountOnExit>
            <Alert severity="info" icon={<VisibilityIcon />}>
              <AlertTitle>Esto es lo que pasaría. Todavía no se ha escrito nada.</AlertTitle>
              {previa !== null && pintarPrevia(previa)}
            </Alert>
          </Collapse>

          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
            {reversible}
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

/** Una cifra de la vista previa. Sirve para que las tres se lean igual. */
export function CifraDePrevia({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <Stack direction="row" spacing={1} justifyContent="space-between" sx={{ minWidth: 0 }}>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
        {etiqueta}
      </Typography>
      <Typography variant="body2" className="ae-cifras" sx={{ fontWeight: 700 }}>
        {valor}
      </Typography>
    </Stack>
  );
}
