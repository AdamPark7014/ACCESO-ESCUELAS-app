'use client';

import * as React from 'react';
import { Alert, Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import DownloadIcon from '@mui/icons-material/DownloadRounded';
import UploadIcon from '@mui/icons-material/UploadFileRounded';

import { useAviso } from '../../../components/ui';
import {
  asistente,
  type EstadoDeRenglon,
  type ResultadoAlumnos,
  type ResultadoPersonal,
} from '../../../lib/api-asistente';
import { NOMBRE_NIVEL, etiquetaDeGrado } from './_piezas/asistente';

type Tipo = 'personal' | 'alumnos';
type Resultado = ResultadoPersonal | ResultadoAlumnos;

const TOPE_MB = 2;
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-MX')} ${n === 1 ? uno : varios}`;

const TEXTOS: Record<Tipo, { intro: string; columnas: string[]; confirmar: (n: number) => string; seguir: string }> = {
  personal: {
    intro:
      'Descarga la plantilla, copia ahí a tu personal y súbela. Antes de crear nada verás renglón por renglón qué está bien y qué falta. A cada cuenta nueva le llega su invitación para elegir contraseña.',
    columnas: ['Nombre', 'Correo', 'Puesto (Docente, Control escolar, Dirección, Caja…)', 'Tope de horas por semana'],
    confirmar: (n) => `Crear ${plural(n, 'cuenta', 'cuentas')} e invitar`,
    seguir: 'Seguir con la carga académica',
  },
  alumnos: {
    intro:
      'Descarga la plantilla, copia ahí a cada alumno con su tutor y súbela. Los hermanos con el mismo correo del tutor quedan en una sola familia. Una CURP que ya está en el padrón no se vuelve a dar de alta.',
    columnas: [
      'Nombre',
      'Apellidos',
      'CURP',
      'Nivel',
      'Grado',
      'Grupo',
      'Tutor',
      'Parentesco',
      'Correo del tutor',
      'Teléfono',
    ],
    confirmar: (n) => `Dar de alta ${plural(n, 'alumno', 'alumnos')}`,
    seguir: 'Volver al alta del colegio',
  },
};

const PINTA: Record<EstadoDeRenglon, { texto: string; color: 'success' | 'default' | 'error' }> = {
  nuevo: { texto: 'Nuevo', color: 'success' },
  existente: { texto: 'Ya existe', color: 'default' },
  error: { texto: 'Con error', color: 'error' },
};

/** Pasos 3 y 5: subir un Excel, revisar renglón por renglón y confirmar. */
export function PasoImportar({
  tipo,
  tenantId,
  alCambiar,
  alSeguir,
}: {
  tipo: Tipo;
  tenantId: string;
  alCambiar: () => void;
  alSeguir?: () => void;
}) {
  const aviso = useAviso();
  const t = TEXTOS[tipo];
  const entrada = React.useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = React.useState<File | null>(null);
  const [res, setRes] = React.useState<Resultado | null>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const [soloErrores, setSoloErrores] = React.useState(false);

  const importar = tipo === 'personal' ? asistente.importarPersonal : asistente.importarAlumnos;

  const revisar = async (f: File) => {
    if (f.size > TOPE_MB * 1024 * 1024) {
      aviso.error(`El archivo pasa de ${TOPE_MB} MB. Quita hojas o columnas que no sean de la plantilla.`);
      return;
    }
    setArchivo(f);
    setOcupado(true);
    try {
      const r = await importar(tenantId, f, false);
      setRes(r);
      setSoloErrores(r.conteos.errores > 0);
    } catch (e) {
      setRes(null);
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const confirmar = async () => {
    if (!archivo) return;
    setOcupado(true);
    try {
      const r = await importar(tenantId, archivo, true);
      setRes(r);
      if (tipo === 'personal') {
        const p = r as ResultadoPersonal;
        const sin = p.invitaciones?.sinEnviar.length ?? 0;
        aviso.exito(
          `${plural(p.creados ?? 0, 'cuenta creada', 'cuentas creadas')}.${sin ? ` ${plural(sin, 'invitación no se pudo enviar', 'invitaciones no se pudieron enviar')}: reenvíalas desde Usuarios.` : ''}`,
        );
      } else {
        const a = (r as ResultadoAlumnos).creado;
        aviso.exito(
          `${plural(a?.alumnos ?? 0, 'alumno', 'alumnos')} y ${plural(a?.familias ?? 0, 'familia nueva', 'familias nuevas')} en el padrón.`,
        );
      }
      alCambiar();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(false);
    }
  };

  const renglones = (res?.renglones ?? []) as Array<
    ResultadoPersonal['renglones'][number] | ResultadoAlumnos['renglones'][number]
  >;
  const visibles = soloErrores ? renglones.filter((r) => r.estado === 'error') : renglones;

  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        {t.intro}
      </Typography>
      {/* Tarjeta del ancho de lo que trae (no estirada a 1,200 px); las columnas como fichas que se leen de un vistazo. */}
      <Card variant="outlined" sx={{ maxWidth: 760 }}>
        <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
          <Stack spacing={1.5}>
            <Typography variant="subtitle2" component="h2">
              Columnas de la plantilla
            </Typography>
            <Stack
              direction="row"
              useFlexGap
              spacing={0.5}
              sx={{ flexWrap: 'wrap' }}
              component="ul"
              aria-label="Columnas de la plantilla"
              style={{ listStyle: 'none', margin: 0, padding: 0 }}
            >
              {t.columnas.map((c) => (
                <li key={c}>
                  <Chip size="small" variant="outlined" label={c} />
                </li>
              ))}
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button
                variant="outlined"
                startIcon={<DownloadIcon />}
                onClick={() =>
                  (tipo === 'personal' ? asistente.plantillaPersonal : asistente.plantillaAlumnos)(tenantId).catch(
                    (e) => aviso.desdeError(e),
                  )
                }
              >
                Descargar la plantilla
              </Button>
              <Button
                variant="contained"
                startIcon={<UploadIcon />}
                onClick={() => entrada.current?.click()}
                disabled={ocupado}
              >
                {archivo ? 'Subir otro archivo' : 'Subir el Excel'}
              </Button>
              <input
                ref={entrada}
                type="file"
                hidden
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void revisar(f);
                }}
              />
            </Stack>
            {archivo && (
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                {archivo.name}
              </Typography>
            )}
          </Stack>
        </CardContent>
      </Card>

      {res && (
        <Stack spacing={1.5}>
          <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap' }} aria-live="polite">
            <Chip label={`${plural(res.conteos.nuevos, 'nuevo', 'nuevos')}`} color="success" variant="outlined" />
            <Chip label={`${plural(res.conteos.existentes, 'ya existe', 'ya existen')}`} variant="outlined" />
            <Chip
              label={`${plural(res.conteos.errores, 'con error', 'con error')}`}
              color={res.conteos.errores ? 'error' : 'default'}
              variant={soloErrores ? 'filled' : 'outlined'}
              onClick={res.conteos.errores ? () => setSoloErrores((v) => !v) : undefined}
            />
            {'familiasNuevas' in res.conteos && (
              <Chip label={plural(res.conteos.familiasNuevas, 'familia nueva', 'familias nuevas')} variant="outlined" />
            )}
          </Stack>

          {res.confirmado ? (
            <Alert severity="success">
              {tipo === 'personal'
                ? `Listo: ${plural((res as ResultadoPersonal).creados ?? 0, 'cuenta creada', 'cuentas creadas')}. Las cuentas que ya existían solo actualizaron su tope de horas.`
                : 'Listo. Ningún consentimiento se da por hecho: cada tutor autoriza el uso del rostro y los avisos desde su portal, contra el aviso de privacidad vigente.'}
              {tipo === 'personal' && ((res as ResultadoPersonal).invitaciones?.sinEnviar.length ?? 0) > 0 && (
                <>
                  {' '}
                  Sin invitación enviada: {(res as ResultadoPersonal).invitaciones!.sinEnviar.join(', ')}. Reenvíala
                  desde Usuarios.
                </>
              )}
            </Alert>
          ) : res.conteos.errores > 0 ? (
            <Alert severity="warning">
              Corrige{' '}
              {res.conteos.errores === 1 ? 'el renglón marcado' : `los ${res.conteos.errores} renglones marcados`} en tu
              Excel y vuelve a subirlo. No se crea nada mientras haya errores.
            </Alert>
          ) : null}

          <Box
            data-scroll-x
            sx={{ overflowX: 'auto', border: 1, borderColor: 'divider', borderRadius: 'var(--ae-radio-md, 8px)' }}
          >
            <Box
              component="table"
              sx={{
                width: '100%',
                minWidth: { xs: 0, md: 640 },
                borderCollapse: 'collapse',
                fontSize: 'var(--ae-texto-sm)',
                '& th': {
                  textAlign: 'left',
                  fontWeight: 500,
                  color: 'text.secondary',
                  px: 1.5,
                  py: 1,
                  whiteSpace: 'nowrap',
                },
                '& td': { px: 1.5, py: 1, borderTop: 1, borderColor: 'divider', verticalAlign: 'top' },
              }}
            >
              <thead>
                <tr>
                  <th scope="col">Renglón</th>
                  <th scope="col">{tipo === 'personal' ? 'Persona' : 'Alumno'}</th>
                  <th scope="col">{tipo === 'personal' ? 'Puesto' : 'Grupo y tutor'}</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {visibles.slice(0, 300).map((r) => (
                  <tr key={r.fila}>
                    <Box component="td" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                      {r.fila}
                    </Box>
                    <td>
                      {'email' in r ? (
                        <>
                          <Box sx={{ fontWeight: 500 }}>{r.nombre || '—'}</Box>
                          <Box sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>{r.email || '—'}</Box>
                        </>
                      ) : (
                        <>
                          <Box sx={{ fontWeight: 500 }}>{`${r.nombre} ${r.apellidos}`.trim() || '—'}</Box>
                          <Box sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>
                            {r.curp || '—'}
                          </Box>
                        </>
                      )}
                    </td>
                    <td>
                      {'email' in r ? (
                        <>
                          {r.puesto || '—'}
                          {r.topeHorasSemana ? (
                            <Box sx={{ color: 'text.secondary' }}>Tope {r.topeHorasSemana} h/sem</Box>
                          ) : null}
                        </>
                      ) : (
                        <>
                          {r.grupo ??
                            (r.nivel && r.grado
                              ? `${etiquetaDeGrado(r.nivel, r.grado)} ${r.letra} · ${NOMBRE_NIVEL[r.nivel]}`
                              : '—')}
                          <Box sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>
                            {r.tutor ? `${r.tutor} (${r.parentesco})` : 'Sin tutor'}
                            {r.familiaExistente ? ' · familia ya registrada' : ''}
                          </Box>
                        </>
                      )}
                    </td>
                    <td>
                      <Chip
                        size="small"
                        label={PINTA[r.estado].texto}
                        color={PINTA[r.estado].color}
                        variant="outlined"
                      />
                      {r.errores.length > 0 && (
                        <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2, color: 'error.main' }}>
                          {r.errores.map((e) => (
                            <li key={e}>{e}</li>
                          ))}
                        </Box>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Box>
          </Box>
          {visibles.length > 300 && (
            <Typography variant="body2" color="text.secondary">
              Se muestran los primeros 300 renglones de {visibles.length.toLocaleString('es-MX')}.
            </Typography>
          )}
        </Stack>
      )}

      <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={1} justifyContent="flex-end">
        {alSeguir && <Button onClick={alSeguir}>{t.seguir}</Button>}
        <Button
          variant="contained"
          onClick={confirmar}
          disabled={
            ocupado ||
            !res ||
            res.confirmado ||
            res.conteos.errores > 0 ||
            res.conteos.nuevos + res.conteos.existentes === 0
          }
        >
          {!res ? 'Sube el archivo para revisarlo' : res.confirmado ? 'Hecho' : t.confirmar(res.conteos.nuevos)}
        </Button>
      </Stack>
    </Stack>
  );
}
