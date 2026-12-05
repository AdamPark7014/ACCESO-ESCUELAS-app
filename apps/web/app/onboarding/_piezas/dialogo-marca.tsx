'use client';

import * as React from 'react';
import {
  Alert,
  Box,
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
import type { MarcaColegio } from '@escuela/dominio';

/**
 * Nombre corto, color y logo del colegio. Es el primer paso del alta: sin él, el portal, las boletas y el
 * panel se ven como de la plataforma. Las reglas de verdad (color hexadecimal, esquemas de logo permitidos, tamaño)
 * las aplica el servidor; aquí solo se evita mandar lo que se sabe que va a rechazar.
 */

/** Lo mismo que `MAX_BYTES_LOGO` y `MAX_NOMBRE_CORTO` del servidor (`escuela/dominio/marca.ts`). */
export const MAX_BYTES_LOGO = 256 * 1024;
export const MAX_NOMBRE_CORTO = 40;

const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Lo que falta o sobra en lo escrito, o `null` si se puede guardar. Puro, para probarlo sin pantalla. */
export function problemaDeMarca(v: { nombreCorto: string; color: string; logo: string }): string | null {
  if (v.nombreCorto.trim().length > MAX_NOMBRE_CORTO) {
    return `El nombre corto cabe en ${MAX_NOMBRE_CORTO} letras.`;
  }
  if (v.color.trim() && !COLOR.test(v.color.trim())) {
    return 'El color va como #RRGGBB, por ejemplo #1b4d3e.';
  }
  const logo = v.logo.trim();
  if (logo && !/^https:\/\//i.test(logo) && !/^data:image\//i.test(logo)) {
    return 'El logo es una dirección que empieza con https:// o una imagen que subas aquí.';
  }
  if (logo.length > MAX_BYTES_LOGO) return 'El logo pesa demasiado: usa una imagen de menos de 190 KB.';
  if (!v.nombreCorto.trim() && !v.color.trim() && !logo) return 'Escribe al menos un dato.';
  return null;
}

type CambiosDeMarca = {
  marcaNombreCorto?: string | null;
  marcaColorPrimario?: string | null;
  marcaLogoUrl?: string | null;
};

/**
 * Solo lo que cambió respecto a la marca que el colegio ya tiene (vacío = quitarlo). Si la marca actual no se pudo
 * leer (`actual === null`) no se sabe qué hay guardado, así que solo se manda lo que la persona escribió y NUNCA un
 * campo vacío: guardar el nombre corto no puede borrar sin avisar el logo ni el color que ya estaban.
 */
export function cambiosDeMarca(
  actual: MarcaColegio | null,
  v: { nombreCorto: string; color: string; logo: string },
): CambiosDeMarca {
  const nuevo = {
    marcaNombreCorto: v.nombreCorto.trim() || null,
    marcaColorPrimario: v.color.trim() || null,
    marcaLogoUrl: v.logo.trim() || null,
  };
  const cambios: CambiosDeMarca = {};
  for (const campo of ['marcaNombreCorto', 'marcaColorPrimario', 'marcaLogoUrl'] as const) {
    if (actual === null) {
      if (nuevo[campo] !== null) cambios[campo] = nuevo[campo];
    } else if (nuevo[campo] !== (actual[campo] || null)) {
      cambios[campo] = nuevo[campo];
    }
  }
  return cambios;
}

export function DialogoMarca({
  abierto,
  marca,
  guardando,
  onCerrar,
  onGuardar,
}: {
  abierto: boolean;
  marca: MarcaColegio | null;
  guardando: boolean;
  onCerrar: () => void;
  onGuardar: (cambios: CambiosDeMarca) => void;
}) {
  const [nombreCorto, setNombreCorto] = React.useState('');
  const [color, setColor] = React.useState('');
  const [logo, setLogo] = React.useState('');
  const [errorDeArchivo, setErrorDeArchivo] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (abierto) {
      setNombreCorto(marca?.marcaNombreCorto ?? '');
      setColor(marca?.marcaColorPrimario ?? '');
      setLogo(marca?.marcaLogoUrl ?? '');
      setErrorDeArchivo(null);
    }
  }, [abierto, marca]);

  const problema = problemaDeMarca({ nombreCorto, color, logo });
  const colorValido = COLOR.test(color.trim());

  function leerArchivo(archivo: File | undefined) {
    setErrorDeArchivo(null);
    if (!archivo) return;
    if (!/^image\//.test(archivo.type)) {
      setErrorDeArchivo('Ese archivo no es una imagen.');
      return;
    }
    const lector = new FileReader();
    lector.onload = () => {
      const url = String(lector.result ?? '');
      if (url.length > MAX_BYTES_LOGO) {
        setErrorDeArchivo('El logo pesa demasiado: usa una imagen de menos de 190 KB.');
        return;
      }
      setLogo(url);
    };
    lector.onerror = () => setErrorDeArchivo('No se pudo leer la imagen.');
    lector.readAsDataURL(archivo);
  }

  return (
    <Dialog open={abierto} onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (problema) return;
          const cambios = cambiosDeMarca(marca, { nombreCorto, color, logo });
          // Nada cambió: no hay nada que mandar al servidor.
          if (Object.keys(cambios).length === 0) onCerrar();
          else onGuardar(cambios);
        }}
      >
        <DialogTitle>Marca del colegio</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              Con esto el panel, el portal de las familias y las boletas dejan de verse como de la plataforma.
              Todo es opcional y se cambia cuando quieras.
            </DialogContentText>
            {marca === null && (
              <Alert severity="info">
                No pudimos leer la marca que ya tiene el colegio. Lo que escribas se guarda y no se borra nada de lo que
                ya había.
              </Alert>
            )}
            <TextField
              label="Nombre corto"
              value={nombreCorto}
              onChange={(e) => setNombreCorto(e.target.value)}
              helperText={`Como sale en barras y pestañas, por ejemplo «Xicoténcatl». Hasta ${MAX_NOMBRE_CORTO} letras.`}
              inputProps={{ maxLength: MAX_NOMBRE_CORTO + 10 }}
              autoFocus
              fullWidth
            />
            <Stack direction="row" spacing={1.5} alignItems="flex-start">
              <TextField
                label="Color del colegio"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="#1b4d3e"
                helperText="Formato #RRGGBB."
                error={color.trim() !== '' && !colorValido}
                fullWidth
              />
              <Box
                aria-hidden
                sx={{
                  mt: 1,
                  width: 40,
                  height: 40,
                  flexShrink: 0,
                  borderRadius: 'var(--ae-radio-sm)',
                  border: '1px solid var(--ae-borde)',
                  bgcolor: colorValido ? color.trim() : 'transparent',
                }}
              />
            </Stack>
            <Stack spacing={1}>
              <TextField
                label="Logo (dirección de la imagen)"
                value={logo.startsWith('data:') ? '' : logo}
                onChange={(e) => setLogo(e.target.value)}
                placeholder="https://colegio.mx/logo.png"
                helperText={logo.startsWith('data:') ? 'Hay una imagen subida desde aquí.' : 'Empieza con https://.'}
                fullWidth
              />
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                <Button component="label" variant="outlined" size="small">
                  Subir una imagen
                  <input
                    hidden
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={(e) => {
                      leerArchivo(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </Button>
                {logo && (
                  // Se pinta con <img>, nunca incrustando un SVG: dentro de un <img> sus scripts no corren.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo} alt="Vista previa del logo" style={{ maxHeight: 40, maxWidth: 160 }} />
                )}
                {logo && (
                  <Button size="small" onClick={() => setLogo('')}>
                    Quitar el logo
                  </Button>
                )}
              </Stack>
              {errorDeArchivo && <Typography variant="body2" color="error" role="alert">{errorDeArchivo}</Typography>}
            </Stack>
            {problema && (nombreCorto || color || logo) && <Alert severity="warning">{problema}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" variant="contained" disabled={Boolean(problema) || guardando}>
            {guardando ? 'Guardando…' : 'Guardar la marca'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
