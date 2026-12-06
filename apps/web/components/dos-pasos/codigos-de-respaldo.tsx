'use client';

import * as React from 'react';
import { Alert, AlertTitle, Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopyOutlined';
import DownloadIcon from '@mui/icons-material/FileDownloadOutlined';
import PrintIcon from '@mui/icons-material/PrintOutlined';
import { textoDeCodigosRespaldo } from '../../lib/dos-pasos';
import { useAviso } from '../ui';
import { ImpresionSolo, VARIABLES_DE_PAPEL } from '../ui/impresion';

/**
 * Los 10 códigos de respaldo: se enseñan UNA vez (el servidor guarda solo su huella), así que esta pantalla es lo
 * único que tiene la persona. Imprimir, descargar o copiar, y no se sigue hasta confirmar que ya los guardó.
 */
export function CodigosDeRespaldo({
  codigos,
  correo,
  guardados,
  onGuardados,
}: {
  codigos: string[];
  correo: string;
  guardados: boolean;
  onGuardados: (v: boolean) => void;
}) {
  const aviso = useAviso();
  const [imprimiendo, setImprimiendo] = React.useState(0);
  const generados = React.useMemo(() => new Date(), []);

  function descargar() {
    // BOM al inicio: el Bloc de notas de Windows abre el archivo como UTF-8 y no rompe las tildes.
    const blob = new Blob(['﻿', textoDeCodigosRespaldo(codigos, correo, generados)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'codigos-de-respaldo.txt';
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigos.join('\n'));
      aviso.exito('Códigos copiados. Pégalos en un lugar seguro, no en un correo.');
    } catch {
      aviso.aviso('Tu navegador no dejó copiar. Usa «Descargar» o «Imprimir».');
    }
  }

  return (
    <Stack spacing={2}>
      <Alert severity="warning">
        <AlertTitle>Solo se muestran ahora</AlertTitle>
        Guárdalos en un lugar seguro, lejos de tu contraseña. Quien los tenga puede entrar a tu cuenta.
      </Alert>

      <Box
        component="ol"
        aria-label="Tus 10 códigos de respaldo"
        sx={{
          // La numeración es la nativa de la lista (`::marker`): cada fila es un solo texto, el código, y el lector de
          // pantalla anuncia «1 de 10». Con el número en otro elemento cada fila parecía una fila de lista de app.
          listStyle: 'decimal',
          m: 0,
          py: 2,
          pr: 2,
          pl: 7,
          display: 'grid',
          gap: 1,
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' },
          bgcolor: 'var(--ae-superficie-hundida)',
          border: '1px solid var(--ae-borde)',
          borderRadius: 1,
        }}
      >
        {codigos.map((c) => (
          <Box
            component="li"
            key={c}
            sx={{
              fontFamily: 'var(--ae-fuente-mono)',
              fontSize: 'var(--ae-texto-base)',
              fontWeight: 600,
              pl: 0.5,
              '&::marker': { color: 'var(--ae-texto-suave)', fontWeight: 400 },
            }}
          >
            {c}
          </Box>
        ))}
      </Box>

      {/* Solo `gap`: con `spacing` también, el botón que baja de renglón queda sangrado por el margen izquierdo. */}
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button variant="outlined" startIcon={<PrintIcon />} onClick={() => setImprimiendo((n) => n + 1)}>
          Imprimir
        </Button>
        <Button variant="outlined" startIcon={<DownloadIcon />} onClick={descargar}>
          Descargar
        </Button>
        <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={() => void copiar()}>
          Copiar
        </Button>
      </Stack>

      <FormControlLabel
        control={<Checkbox checked={guardados} onChange={(e) => onGuardados(e.target.checked)} />}
        label="Ya guardé mis códigos en un lugar seguro"
        sx={{ alignItems: 'flex-start', '& .MuiCheckbox-root': { pt: 0.5 } }}
      />

      <ImpresionSolo disparo={imprimiendo}>
        <Box sx={{ ...VARIABLES_DE_PAPEL, p: 4, maxWidth: 640 }}>
          <Typography component="h1" sx={{ fontSize: 24, fontWeight: 700, mb: 1 }}>
            Códigos de respaldo
          </Typography>
          <Typography sx={{ fontSize: 14, mb: 0.5 }}>Cuenta: {correo}</Typography>
          <Typography sx={{ fontSize: 14, mb: 2 }}>
            Generados el {generados.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}
          </Typography>
          <Typography sx={{ fontSize: 14, mb: 2 }}>
            Si pierdes tu teléfono, cada código te deja entrar una vez. Guarda esta hoja en un lugar seguro, lejos de tu
            contraseña.
          </Typography>
          <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 1.5, fontFamily: 'var(--ae-fuente-mono)', fontSize: 18 }}>
            {codigos.map((c, i) => (
              <li key={c}>
                {String(i + 1).padStart(2, ' ')}. {c}
              </li>
            ))}
          </Box>
        </Box>
      </ImpresionSolo>
    </Stack>
  );
}
