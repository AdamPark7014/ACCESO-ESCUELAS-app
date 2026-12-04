'use client';

import * as React from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Link,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import { avisoDePrivacidad, type AvisoDePrivacidadVigente } from '../../../lib/api';
import { EstadoError } from '../../../components/ui';
import { fechaLarga } from '../../../lib/reloj';

/**
 * El aviso de privacidad, donde de verdad hace falta: al lado de la firma.
 *
 * ── Por qué esto no es un adorno legal ──
 *
 * El consentimiento de esta plataforma se guarda con el **hash** del aviso
 * vigente (`Consentimiento.avisoHash`, ver ADR-0005). Es decir: la firma dice
 * «autoricé, y esto era exactamente lo que decía el documento». Muy correcto
 * — salvo que hasta ahora **el documento no se podía abrir desde ninguna
 * parte**. Existía en la base, se le calculaba el hash, se sellaba en cada
 * firma, y ningún endpoint lo devolvía.
 *
 * Un padre que firma un documento que no puede leer no está consintiendo;
 * está pulsando un botón. El art. 15 de la LFPDPPP pide lo contrario, y el
 * art. 8 exige que para datos sensibles —el rostro de un menor lo es— el
 * consentimiento sea expreso y por escrito.
 *
 * ── Por qué se carga al abrir y no antes ──
 *
 * El aviso es un texto largo que casi nadie abre, y el portal se ve desde el
 * teléfono en la fila de la salida. Pedirlo en cada carga sería gastar datos
 * de la familia en algo que se consulta una vez.
 */
export function EnlaceAlAviso({ tenantId }: { tenantId: string }) {
  const [abierto, setAbierto] = React.useState(false);

  return (
    <>
      <Link
        component="button"
        type="button"
        variant="body2"
        onClick={() => setAbierto(true)}
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.5,
          // Objetivo táctil: esto se pulsa con el pulgar en un teléfono; con ratón no hace falta (canon de escritorio 28–40).
          '@media (pointer: coarse), (max-width: 599px)': { minHeight: 44 },
          textAlign: 'left',
        }}
      >
        <DescriptionOutlinedIcon fontSize="small" aria-hidden />
        Leer el aviso de privacidad del colegio
      </Link>
      {abierto && <DialogoAviso tenantId={tenantId} onCerrar={() => setAbierto(false)} />}
    </>
  );
}

function DialogoAviso({ tenantId, onCerrar }: { tenantId: string; onCerrar: () => void }) {
  const [aviso, setAviso] = React.useState<AvisoDePrivacidadVigente | null>(null);
  const [error, setError] = React.useState<unknown>(null);

  React.useEffect(() => {
    let vigente = true;
    avisoDePrivacidad
      .vigente(tenantId)
      .then((a) => vigente && setAviso(a))
      .catch((e) => vigente && setError(e));
    return () => {
      vigente = false;
    };
  }, [tenantId]);

  return (
    <Dialog open onClose={onCerrar} fullWidth maxWidth="sm" aria-labelledby="aviso-titulo" scroll="paper">
      <DialogTitle id="aviso-titulo">Aviso de privacidad</DialogTitle>
      <DialogContent dividers>
        {error != null && <EstadoError error={error} />}
        {!aviso && error == null && (
          <Stack spacing={1} aria-busy>
            <Skeleton height={24} />
            <Skeleton height={24} />
            <Skeleton height={24} width="70%" />
          </Stack>
        )}
        {aviso && (
          <Stack spacing={2}>
            {/* `white-space: pre-wrap` y no un render de markdown: el cuerpo lo
                escribe el colegio y su hash es lo que se firmó. Interpretarlo
                como marcado cambiaría lo que se ve respecto de lo que se selló,
                y además dejaría que un colegio inyecte formato en el portal. */}
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
              {aviso.cuerpo}
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
              {/* `new Date(...)` y no la cadena tal cual: `fechaLarga` trata un
                  string como fecha SUELTA («2026-09-04») y le pega la hora
                  ancla, así que un instante ISO completo le sale «Invalid time
                  value». `publicadoEn` es un instante. Con el año, que aquí sí
                  importa: es la fecha de un documento legal. */}
              Versión {aviso.version} · publicada el{' '}
              {fechaLarga(new Date(aviso.publicadoEn), { conAno: true })}
              {/* La huella completa no le dice nada a una familia; que exista,
                  sí. Es la prueba de que lo que se firmó es este texto y no
                  otro que se cambió después. */}
              <br />
              Huella del documento: {aviso.hash.slice(0, 16)}…
            </Typography>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCerrar} variant="contained">
          Cerrar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
