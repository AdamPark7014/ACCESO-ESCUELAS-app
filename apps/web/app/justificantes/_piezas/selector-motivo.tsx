'use client';

import * as React from 'react';
import { Chip, FormHelperText, Stack, TextField, Typography } from '@mui/material';
import {
  AYUDAS_CATEGORIA_JUSTIFICANTE,
  CATEGORIAS_JUSTIFICANTE,
  ETIQUETAS_CATEGORIA_JUSTIFICANTE,
  NOTA_JUSTIFICANTE_MAX,
  type CategoriaJustificante,
} from '@escuela/dominio';

/**
 * El motivo de un justificante, igual en la ventanilla y en el portal de la familia (Adam, 05-12-2026, e): una
 * categoría de lista cerrada —lo que lee el expediente— y, aparte, una nota reservada. «Otro motivo» pide la
 * nota; con las otras dos es opcional. La categoría y la nota son dato de salud
 * de un menor: la API solo las manda a prefectura, control escolar, administración, la familia y el propio alumno. No
 * salen en avisos ni en la bitácora.
 */
export function SelectorDeMotivo({
  categoria,
  nota,
  onCategoria,
  onNota,
  intentoGuardar,
  idBase,
  desdeLaFamilia = false,
}: {
  categoria: CategoriaJustificante | null;
  nota: string;
  onCategoria: (c: CategoriaJustificante) => void;
  onNota: (n: string) => void;
  /** Ya se pulsó Guardar: lo que falta se marca en rojo. */
  intentoGuardar: boolean;
  /** Distingue los ids si hubiera dos selectores en una pantalla. */
  idBase: string;
  /** Quien teclea es la familia: la ayuda no le dice que «la familia» leerá su propia nota. */
  desdeLaFamilia?: boolean;
}) {
  const idEtiqueta = `${idBase}-motivo`;
  const notaObligatoria = categoria === 'OTRO';
  return (
    <Stack spacing={1.5}>
      <Stack spacing={0.5}>
        <Typography id={idEtiqueta} variant="body2" sx={{ fontWeight: 600 }}>
          ¿Por qué faltó? *
        </Typography>
        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} role="radiogroup" aria-labelledby={idEtiqueta} aria-required="true">
          {CATEGORIAS_JUSTIFICANTE.map((c) => {
            const elegida = categoria === c;
            return (
              <Chip
                key={c}
                role="radio"
                aria-checked={elegida}
                label={ETIQUETAS_CATEGORIA_JUSTIFICANTE[c]}
                variant={elegida ? 'filled' : 'outlined'}
                color={elegida ? 'primary' : 'default'}
                onClick={() => onCategoria(c)}
                sx={{ minHeight: 44, px: 0.5 }}
              />
            );
          })}
        </Stack>
        <FormHelperText error={intentoGuardar && !categoria} sx={{ mx: 0 }}>
          {categoria
            ? AYUDAS_CATEGORIA_JUSTIFICANTE[categoria]
            : desdeLaFamilia
              ? 'Elige una: solo la leen prefectura, control escolar y administración.'
              : 'Elige una: solo la leen prefectura, control escolar, administración y la familia.'}
        </FormHelperText>
      </Stack>
      <TextField
        label={notaObligatoria ? 'Nota (obligatoria con «Otro motivo»)' : 'Nota (opcional)'}
        value={nota}
        onChange={(e) => onNota(e.target.value)}
        multiline
        minRows={2}
        inputProps={{ maxLength: NOTA_JUSTIFICANTE_MAX }}
        helperText={`${nota.length}/${NOTA_JUSTIFICANTE_MAX} · ${
          desdeLaFamilia
            ? 'Reservada: solo la leen prefectura, control escolar y administración. No sale en avisos ni en el expediente.'
            : 'Reservada: la leen prefectura, control escolar, administración y la familia. Los demás roles solo ven fechas y estado.'
        }`}
        error={intentoGuardar && notaObligatoria && !nota.trim()}
        required={notaObligatoria}
        fullWidth
      />
    </Stack>
  );
}
