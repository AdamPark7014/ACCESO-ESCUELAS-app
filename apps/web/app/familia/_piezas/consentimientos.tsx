'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import type {
  ConsentimientoDelPortal,
  HijoPortalFamilia,
  PropositoConsentimiento,
} from '@escuela/dominio';
import { api, portalFamilia } from '../../../lib/api';
import { useAviso, useConfirmar } from '../../../components/ui';
import { nivelLegible } from '../../../lib/formato';
import { fechaMedia } from '../../../lib/reloj';
import { EnlaceAlAviso } from './aviso-privacidad';

/**
 * Los permisos que la familia le da al colegio.
 *
 * ── Qué había aquí antes ──
 *
 * Esto era la PORTADA del portal. Lo primero que veía un papá al entrar era
 * un párrafo que decía «esta plataforma no almacena plantillas ni photoData»
 * y tres botones: «Autorizar Rostro / biométricos», «Autorizar Comunicaciones»,
 * «Autorizar Aula digital». `photoData` es un nombre de campo de una API. Nadie
 * fuera de este repositorio sabe qué es, y quien lo lee y no lo entiende no
 * firma: se queda con la sensación de que le están escondiendo algo.
 *
 * ── Qué es ahora ──
 *
 * Lo último de la pantalla, porque un permiso se firma una vez y la hora de
 * entrada se consulta todos los días. Y escrito en la lengua en la que se
 * habla de los hijos: «entrar con la cara», no `FACIAL_BIOMETRICO`.
 *
 * ── Dos precisiones que la pantalla no puede saltarse ──
 *
 * 1. `GET /familia/consentimientos` devuelve SOLO los que firmó **este** tutor.
 *    Si el permiso lo dio la madre, el padre ve la casilla vacía. Por eso el
 *    texto dice «no lo has autorizado **tú**» y nunca «no está autorizado»:
 *    afirmar lo segundo sería mentir con los datos a la vista.
 * 2. Hay tutores con `puedeConsentir: false` —la abuela que recoge, el tío
 *    autorizado—. La API les responde 403 al intentar firmar
 *    (`consentimiento.service.ts`). Aquí se les explica antes, no se les deja
 *    pulsar un botón que va a rebotar.
 */

interface Proposito {
  id: PropositoConsentimiento;
  titulo: string;
  para: string;
  /** El matiz que hace falta antes de firmar. Solo donde de verdad lo hay. */
  letraChica?: string;
}

/**
 * El orden importa: primero el que tiene consecuencias de verdad. El resto
 * son comodidades.
 */
const PROPOSITOS: Proposito[] = [
  {
    id: 'FACIAL_BIOMETRICO',
    titulo: 'Entrar con la cara',
    para: 'Para que pase el torniquete mirando a la cámara, sin sacar credencial.',
    letraChica:
      'Su cara se da de alta en el equipo del fabricante del torniquete, que es donde vive. ' +
      'En este portal no se guarda ninguna foto suya ni ninguna medida de su cara: solo la ' +
      'fecha en que se dio de alta. Se vuelve a hacer cada ciclo escolar, porque la cara de ' +
      'un niño cambia y el lector deja de reconocerla.',
  },
  {
    id: 'COMUNICACIONES',
    titulo: 'Avisos de entrada y salida',
    para: 'Para avisarte en cuanto entra o sale, y cuando hay una tarea o un pago.',
  },
  {
    id: 'LMS',
    titulo: 'Aula digital',
    para: 'Para que use la plataforma de tareas, materiales y calificaciones del colegio.',
  },
  {
    id: 'DATOS_SALUD',
    titulo: 'Ficha médica',
    para: 'Para que la dirección pueda capturar y actualizar sus alergias, medicamentos y contactos de emergencia.',
    letraChica:
      'Tú puedes llenar la ficha tú mismo sin esto. La ven la dirección, sus maestros (sin seguro ni médico) ' +
      'y tu familia, y cada consulta queda registrada.',
  },
  {
    id: 'IMAGEN_ALUMNO',
    titulo: 'Fotos y video de actividades',
    para: 'Para el festival, el periódico mural y las publicaciones del colegio.',
    letraChica:
      'Esto es aparte de lo del torniquete. Puedes decir que sí a entrar con la cara y que ' +
      'no a que salga en las fotos del festival, o al revés.',
  },
  {
    id: 'ANALITICA',
    titulo: 'Estadísticas del plantel',
    para: 'Para los informes de puntualidad y asistencia que revisa la dirección.',
    letraChica: 'Son cifras del grupo entero. Su nombre no aparece en esos informes.',
  },
];

/** Los propósitos en su orden, para quien cuenta lo pendiente (`pendientes.ts`). */
export const IDS_PROPOSITOS: readonly PropositoConsentimiento[] = PROPOSITOS.map((p) => p.id);

function FilaProposito({
  proposito,
  otorgado,
  puedeConsentir,
  ocupado,
  onAutorizar,
  onRetirar,
}: {
  proposito: Proposito;
  otorgado: ConsentimientoDelPortal | undefined;
  puedeConsentir: boolean;
  ocupado: boolean;
  onAutorizar: () => void;
  onRetirar: (c: ConsentimientoDelPortal) => void;
}) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1.5}
      alignItems={{ sm: 'flex-start' }}
      justifyContent="space-between"
    >
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
          <Typography variant="subtitle1" component="h4" sx={{ fontWeight: 700 }}>
            {proposito.titulo}
          </Typography>
          {otorgado && (
            <Chip
              size="small"
              icon={<CheckCircleIcon />}
              color="success"
              variant="outlined"
              /* La fecha de una firma se lee en la hora del plantel, no en la
                 del teléfono. Un papá que autoriza a las 7 de la tarde desde
                 México veía «5 de septiembre» si el aparato estaba en horario
                 de otro país. `fechaMedia` la ancla. */
              label={`Autorizado el ${fechaMedia(new Date(otorgado.otorgadoEn))}`}
            />
          )}
        </Stack>
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.25 }}>
          {proposito.para}
        </Typography>
        {proposito.letraChica && (
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)', display: 'block', mt: 0.5 }}>
            {proposito.letraChica}
          </Typography>
        )}
      </Box>

      <Box sx={{ flexShrink: 0 }}>
        {!puedeConsentir ? (
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
            {otorgado ? 'Autorizado por otro tutor' : 'No te corresponde a ti'}
          </Typography>
        ) : otorgado ? (
          <Button size="small" color="warning" disabled={ocupado} onClick={() => onRetirar(otorgado)}>
            Retirar permiso
          </Button>
        ) : (
          <Button size="small" variant="contained" disabled={ocupado} onClick={onAutorizar}>
            Autorizar
          </Button>
        )}
      </Box>
    </Stack>
  );
}

/**
 * El pie legal.
 *
 * OJO con lo que devuelve `GET /privacidad/aviso`: NO es el aviso de
 * privacidad del colegio, es el descargo de la plataforma («no afirma
 * cumplimiento de la LFPDPPP», `privacidad.service.ts → avisosLegales`).
 * Una primera versión de esta pantalla lo enseñaba bajo el botón «Leer el
 * aviso de privacidad completo» y un papá se habría llevado el texto
 * equivocado creyendo que era el bueno.
 *
 * Ese pendiente ya está cerrado (5-sep-2026): `GET /privacidad/aviso-vigente`
 * devuelve el cuerpo del aviso del colegio a cualquier rol del plantel, tutor
 * incluido, y `EnlaceAlAviso` lo abre desde aquí mismo. Antes solo llegaban la
 * versión y el hash dentro de cada consentimiento, así que un papá firmaba un
 * documento que la plataforma guardaba y no le enseñaba.
 */
function PieDePrivacidad({
  tenantId,
  version,
}: {
  tenantId: string;
  version: string | undefined;
}) {
  const [descargo, setDescargo] = React.useState<string | null>(null);

  React.useEffect(() => {
    let vivo = true;
    api.privacidad
      .aviso(tenantId)
      .then((r) => {
        if (vivo) setDescargo(r.aviso);
      })
      // Es letra pequeña informativa: sin ella la pantalla sigue completa.
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [tenantId]);

  return (
    <Box>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
        {/* Decía «el texto completo lo entrega la escuela; si no lo tienes,
            pídelo en dirección». Era verdad y era vergonzoso: la plataforma
            guardaba el aviso, le sellaba la huella a cada firma, y mandaba al
            papá a pedir en persona el documento que acababa de firmar. Ya se
            puede leer aquí, así que la frase sobra. */}
        {version
          ? `Firmaste la versión ${version} del aviso de privacidad del colegio. `
          : 'Antes de autorizar cualquier cosa, el colegio tiene que entregarte su aviso de privacidad. '}
        Puedes leerlo completo aquí abajo, cuando quieras.
      </Typography>
      {descargo && (
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)', display: 'block', mt: 1 }}>
          Sobre esta plataforma: {descargo}
        </Typography>
      )}
    </Box>
  );
}

export function Consentimientos({
  tenantId,
  hijos,
  consentimientos,
  onCambio,
}: {
  tenantId: string;
  hijos: HijoPortalFamilia[];
  consentimientos: ConsentimientoDelPortal[];
  onCambio: () => Promise<void> | void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const [ocupado, setOcupado] = React.useState<string | null>(null);
  /* Con tres hijos son quince filas (el contrato lo dice: «no se apilan»).
     Con uno solo, el bloque va abierto; con varios, cada hijo va plegado y su
     cabecera dice cuántos firmaste. Nada queda escondido sin decirlo. */
  const [abiertos, setAbiertos] = React.useState<Set<string>>(
    () => new Set(hijos.length === 1 ? hijos.map((h) => h.id) : []),
  );
  const alternar = (id: string) =>
    setAbiertos((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  const otorgadoDe = (alumnoId: string, proposito: PropositoConsentimiento) =>
    consentimientos.find(
      (c) => c.alumnoId === alumnoId && c.proposito === proposito && c.estado === 'OTORGADO',
    );

  async function autorizar(hijo: HijoPortalFamilia, p: Proposito) {
    // El biométrico de un menor no se firma de un clic distraído: se lee
    // primero qué implica. Los demás ya llevan la explicación a la vista.
    if (p.id === 'FACIAL_BIOMETRICO') {
      const r = await confirmar({
        titulo: `¿Autorizas que ${hijo.persona.nombre} entre con la cara?`,
        descripcion: (
          <Stack spacing={1}>
            <span>
              Su cara se dará de alta en el equipo del torniquete para que pueda pasar sin
              credencial. En este portal no se guardará ninguna foto suya.
            </span>
            <span>
              Puedes retirar este permiso cuando quieras, desde aquí mismo, y entonces
              volverá a entrar con credencial.
            </span>
            {/* Aquí y no solo arriba: este es el instante en que la firma se
                amarra a la huella del aviso. Que se pueda leer sin cerrar el
                diálogo y perder el hilo. */}
            <EnlaceAlAviso tenantId={tenantId} />
          </Stack>
        ),
        textoConfirmar: 'Sí, autorizo',
        textoCancelar: 'Ahora no',
      });
      if (!r.confirmado) return;
    }

    setOcupado(`${hijo.id}:${p.id}`);
    try {
      await portalFamilia.otorgarConsentimiento(tenantId, {
        alumnoId: hijo.id,
        proposito: p.id,
      });
      aviso.exito(`Listo: "${p.titulo}" queda autorizado para ${hijo.persona.nombre}.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function retirar(hijo: HijoPortalFamilia, p: Proposito, c: ConsentimientoDelPortal) {
    const r = await confirmar({
      titulo: `¿Retirar "${p.titulo}"?`,
      descripcion:
        p.id === 'FACIAL_BIOMETRICO'
          ? `${hijo.persona.nombre} dejará de poder entrar con la cara y tendrá que pasar con credencial. Puedes volver a autorizarlo cuando quieras.`
          : `Se retira el permiso para ${hijo.persona.nombre}. Puedes volver a darlo cuando quieras.`,
      destructivo: true,
      textoConfirmar: 'Retirar',
      textoCancelar: 'Dejarlo como está',
    });
    if (!r.confirmado) return;

    setOcupado(`rev:${c.id}`);
    try {
      await portalFamilia.revocarConsentimiento(tenantId, c.id);
      aviso.exito(`Retirado: "${p.titulo}" para ${hijo.persona.nombre}.`);
      await onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  return (
    <Stack spacing={2}>
      <Alert severity="info" icon={<CheckCircleIcon />}>
        {/* `36em`: el `p` de un Alert queda fuera del tope de renglón de `globals.css` y en escritorio daba 118 letras por línea. */}
        <Typography variant="body2" sx={{ maxWidth: '36em' }}>
          <strong>El colegio no guarda fotos de tus hijos.</strong> Ni aquí ni en un
          respaldo. Por eso ves un círculo con sus iniciales y no su cara: es a propósito.
          Lo que hace falta para que el torniquete lo reconozca vive en el equipo del
          fabricante, y aquí solo queda la fecha en que se dio de alta.
        </Typography>
      </Alert>

      {/* El documento que se firma, legible desde donde se firma.
          Cada autorización guarda la huella del aviso vigente en ese momento
          (ADR-0005), así que esto no es un enlace de cortesía: es el texto al
          que queda amarrada la firma. Antes no se podía abrir desde ninguna
          parte de la plataforma. */}
      <EnlaceAlAviso tenantId={tenantId} />

      {hijos.map((hijo) => {
        const puedeConsentir = hijo.tutores[0]?.puedeConsentir ?? false;
        const firmados = PROPOSITOS.filter((p) => otorgadoDe(hijo.id, p.id)).length;
        const abierto = abiertos.has(hijo.id);
        const idCuerpo = `permisos-${hijo.id}`;
        return (
          <Card key={hijo.id} component="article">
            <CardContent>
              <Stack spacing={2}>
                <Stack
                  direction="row"
                  spacing={1.5}
                  alignItems="flex-start"
                  justifyContent="space-between"
                  sx={{ flexWrap: 'wrap', rowGap: 1 }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="h6" component="h3" sx={{ overflowWrap: 'anywhere' }}>
                      {hijo.persona.nombre}
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      {hijo.grupo?.nombre ?? 'Sin grupo'} · {nivelLegible(hijo.nivel)}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        display: 'block',
                        mt: 0.5,
                        fontWeight: 700,
                        color:
                          !puedeConsentir || firmados === PROPOSITOS.length
                            ? 'var(--ae-texto-suave)'
                            : 'var(--ae-aviso)',
                      }}
                    >
                      {puedeConsentir
                        ? `Firmaste ${firmados} de ${PROPOSITOS.length} permisos`
                        : 'Los firma quien tiene la patria potestad'}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    onClick={() => alternar(hijo.id)}
                    aria-expanded={abierto}
                    aria-controls={idCuerpo}
                    endIcon={abierto ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                    sx={{ flexShrink: 0 }}
                  >
                    {abierto ? 'Ocultar' : 'Ver permisos'}
                  </Button>
                </Stack>

                <Collapse in={abierto} id={idCuerpo} unmountOnExit={false}>
                <Stack spacing={2}>

                {!puedeConsentir && (
                  <Alert severity="warning">
                    Como {hijo.tutores[0]?.parentesco ?? 'tutor registrado'} puedes ver su
                    expediente y recibir avisos, pero no autorizar el tratamiento de sus
                    datos: eso lo firma quien tiene la patria potestad o la tutela legal.
                  </Alert>
                )}

                {hijo.credencialAlterna && (
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Entra con credencial y no con la cara: la cámara del torniquete está
                    puesta a la altura de un adolescente y no alcanza a los más pequeños.
                  </Typography>
                )}

                <Stack spacing={2} divider={<Divider flexItem />}>
                  {PROPOSITOS.map((p) => {
                    const otorgado = otorgadoDe(hijo.id, p.id);
                    return (
                      <FilaProposito
                        key={p.id}
                        proposito={p}
                        otorgado={otorgado}
                        puedeConsentir={puedeConsentir}
                        ocupado={
                          ocupado === `${hijo.id}:${p.id}` ||
                          (otorgado ? ocupado === `rev:${otorgado.id}` : false)
                        }
                        onAutorizar={() => void autorizar(hijo, p)}
                        onRetirar={(c) => void retirar(hijo, p, c)}
                      />
                    );
                  })}
                </Stack>

                <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                  Aquí solo aparecen los permisos que firmaste tú. Si el otro tutor autorizó
                  algo, lo verá en su propia cuenta.
                </Typography>
                </Stack>
                </Collapse>
              </Stack>
            </CardContent>
          </Card>
        );
      })}

      <PieDePrivacidad tenantId={tenantId} version={consentimientos[0]?.aviso?.version} />
    </Stack>
  );
}
