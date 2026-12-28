'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  Typography,
} from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import Link from 'next/link';
import type { JornadaEscolar, NivelEscolar, ResumenDeJornada } from '@escuela/dominio';

import {
  Cargando,
  EstadoError,
  FilaKpis,
  Kpi,
  Pagina,
  Seccion,
  useAviso,
  usePermisos,
} from '../../../components/ui';
import { esProhibido, jornadaEscolar, type CambioDeJornada } from '../../../lib/api';
import { useUsuario } from '../../../components/sesion-guard';
import {
  esFinDeSemana,
  fechaEscolarDeHoy,
  fechaLarga,
  fechaYHora,
  hhmmLegible,
} from '../../../lib/reloj';
import { NIVELES, nombreDeNivel, useJornada, ventanaLegible } from '../../../lib/jornada';
import { puedeConfigurarJornada } from '../_piezas/jornada';
import { FormularioNivel } from './_piezas/formulario-nivel';
import { PanelReclasificar } from './_piezas/reclasificar';

/**
 * Jornada escolar — la política de puntualidad del colegio, por fin visible.
 *
 * ══════════════════════════════════════════════════════════════════════════
 * POR QUÉ ESTÁ AQUÍ Y NO EN `/jornada`
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Es una ruta hija de Asistencia (`/asistencia/jornada`), no un destino del
 * menú. Tres preguntas y tres respuestas:
 *
 * **¿Quién la usa?** Solo ADMIN y DIRECTOR pueden cambiar algo aquí —las tres
 * rutas de escritura son suyas—. Un DOCENTE o un OPERADOR pueden mirarla, y es
 * bueno que puedan: explica por qué un alumno suyo sale con retardo. Pero de
 * diecisiete destinos del menú, esta sería la única que solo dos roles pueden
 * usar de verdad.
 *
 * **¿Cada cuánto?** Una vez al instalar el colegio, y luego casi nunca: cuando
 * cambia el horario del ciclo. La reclasificación del histórico es todavía más
 * rara —es una migración, no una tarea—. El menú lateral es para lo que se
 * hace a diario; meter aquí una pantalla anual empuja hacia abajo Asistencia y
 * Alumnos, que se abren cada mañana.
 *
 * **¿Desde dónde se llega?** Desde Asistencia, siempre. Nadie se levanta
 * queriendo «ver la jornada»: se levanta viendo 38 retardos en el pase de
 * lista y preguntándose contra qué hora. Ese es el momento en que hace falta
 * esta pantalla, y el camino corto desde ahí es un botón en la cabecera de esa
 * pantalla, no un viaje al menú. De propina, `estaActivo()` en
 * `components/navegacion.tsx` marca «Asistencia» como sección activa mientras
 * se está aquí —usa `startsWith`— así que el usuario no pierde de vista de
 * dónde salió.
 *
 * El encargo ofrecía `app/jornada/**` como alternativa. Se descartó por un
 * cuarto motivo, práctico: una ruta de primer nivel sin entrada en el menú es
 * una pantalla que no existe, y la entrada del menú vive en
 * `components/navegacion.tsx`, que es de otro dueño. La ruta hija se sostiene
 * sola y no obliga a tocar el chasis.
 *
 * ══════════════════════════════════════════════════════════════════════════
 *
 * Lo que la pantalla NO hace: clasificar. El veredicto de cada paso lo emite
 * el motor del servidor en el momento del paso. Aquí solo se escribe la regla
 * con la que lo emitirá de aquí en adelante, y —con el botón de reclasificar—
 * se le pide que vuelva a juzgar lo ya ocurrido.
 */

const numero = (n: number) => new Intl.NumberFormat('es-MX').format(n);

export function PantallaJornada() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const tenantId = yo?.tenantId ?? null;

  const puedeEditar = puedeConfigurarJornada(permisos.rol);

  const { porNivel, cargando, error, recargar } = useJornada(tenantId);

  const [editando, setEditando] = React.useState<NivelEscolar | null>(null);
  const [guardando, setGuardando] = React.useState(false);

  // El día de hoy, para atar la política a un número real. Es la respuesta a
  // «¿y esto en qué se nota?»: aquí están los retardos que produjo la jornada
  // que se ve arriba.
  const hoy = fechaEscolarDeHoy();
  const [resumen, setResumen] = React.useState<ResumenDeJornada | null>(null);
  // Hasta que contesta no se pinta lo de abajo: «Hoy» llegaba después y lo empujaba todo (CLS 0.36).
  const [resumenListo, setResumenListo] = React.useState(false);

  const cargarResumen = React.useCallback(async () => {
    // `/jornada/resumen`: DOCENTE y TUTOR fuera; RECEPCION sí (caseta).
    if (!tenantId) return;
    if (!permisos.puedeVerResumenJornada) {
      setResumen(null);
      setResumenListo(true);
      return;
    }
    try {
      setResumen(await jornadaEscolar.resumen(tenantId, hoy));
    } catch (e) {
      // Un 403 aquí no es un fallo de la pantalla: es que ese rol no cuenta
      // días, y lo demás —el horario— sí lo puede ver. Se calla y no se pinta.
      if (!esProhibido(e)) console.warn('No se pudo leer el resumen del día:', e);
      setResumen(null);
    } finally {
      setResumenListo(true);
    }
  }, [tenantId, hoy, permisos.puedeVerResumenJornada]);

  React.useEffect(() => {
    void cargarResumen();
  }, [cargarResumen]);

  async function guardar(cambios: CambioDeJornada) {
    if (!tenantId || !editando) return;
    setGuardando(true);
    try {
      const nueva = await jornadaEscolar.actualizar(tenantId, editando, cambios);
      // Sin punto detrás de la hora: `hhmmLegible` acaba en «a.m.»/«p.m.» y el
      // punto ya viene puesto. La frase sigue con «y», no con mayúscula.
      aviso.exito(
        `${nombreDeNivel(nueva.nivel)}: la entrada cierra a las ${hhmmLegible(nueva.entradaHasta)} ` +
          'y rige para los pasos de aquí en adelante.',
      );
      setEditando(null);
      await recargar();
      await cargarResumen();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  const sinConfigurar = NIVELES.filter((n) => porNivel.get(n)?.configurada === false);

  // Al guardar se vuelve a leer: con datos ya en pantalla no se regresa al esqueleto.
  const listo = resumenListo && (!cargando || porNivel.size > 0);

  const pasosDeHoy = resumen
    ? resumen.entradas + resumen.retardos + resumen.salidas + resumen.ninguna + resumen.sinClasificar
    : 0;

  return (
    <Pagina
      titulo="Jornada escolar"
      migas={[
        <Link key="entradas" href="/asistencia" style={{ color: 'var(--ae-enlace)' }}>
          Entradas
        </Link>,
        <Typography key="jornada" variant="inherit" color="text.primary">
          Jornada
        </Typography>,
      ]}
      descripcion={
        <>
          A qué hora abre y cierra la entrada de cada nivel. Es la regla con la que el sistema
          decide si un paso es puntual o retardo. Nunca cierra una puerta: un alumno que llega tarde
          pasa igual.
        </>
      }
      acciones={
        <Button component={Link} href="/asistencia" variant="outlined">
          Volver a las entradas
        </Button>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void recargar()} />}

      {!puedeEditar && (
        <Alert severity="info">
          Estás viendo la jornada en modo lectura. Cambiar el horario y reclasificar el histórico
          son cosa de administración y dirección.
        </Alert>
      )}

      {!listo && <Cargando etiqueta="Cargando la jornada del plantel…" alto={420} />}

      {/* ── Lo que produjo hoy esta jornada ─────────────────────────────── */}
      {listo && resumen && pasosDeHoy === 0 && (
        <Alert severity="info">
          {esFinDeSemana(hoy)
            ? `${fechaLarga(hoy)}: el plantel no abre, así que la jornada de arriba no ha decidido nada hoy.`
            : `Todavía no hay ningún paso registrado el ${fechaLarga(hoy)}. Cuando los haya, aquí se verá cuántos clasificó como retardo la jornada de arriba.`}
        </Alert>
      )}

      {/* Cuatro ceros no informan de nada y encima harían leer «todos los pasos
          de hoy tienen veredicto» sobre cero pasos, que es cierto y suena a
          falso. Con datos, en cambio, esta fila es la prueba de que la política
          de arriba se nota abajo. */}
      {listo && resumen && pasosDeHoy > 0 && (
        <Seccion
          titulo="Hoy"
          descripcion={`${fechaLarga(hoy)}, según el veredicto guardado en cada paso.`}
        >
          <FilaKpis>
            {/* Se cuentan PASOS, no alumnos, y hay que decirlo: el pase de
                lista cuenta alumnos y un niño que cruza dos veces sale una vez
                allí y dos aquí. Sin la palabra «pasos», los dos números se
                leerían como el mismo dato mal calculado. */}
            <Kpi
              etiqueta="Entradas a tiempo"
              valor={numero(resumen.entradas)}
              ayuda="pasos dentro de la ventana de su nivel"
              tono="permitido"
            />
            <Kpi
              etiqueta="Retardos"
              valor={numero(resumen.retardos)}
              ayuda="pasos después de la hora límite de su nivel"
              tono="retardo"
            />
            <Kpi
              etiqueta="Salidas"
              valor={numero(resumen.salidas)}
              ayuda="la salida nunca cuenta como retardo"
              tono="neutro"
            />
            <Kpi
              etiqueta="Sin clasificar"
              valor={numero(resumen.sinClasificar)}
              ayuda={
                resumen.sinClasificar === 0
                  ? 'todos los pasos de hoy tienen veredicto'
                  : 'pasos que falta clasificar'
              }
              tono={resumen.sinClasificar === 0 ? 'neutro' : 'silencioso'}
              detalle="No son alumnos puntuales: son pasos sin veredicto. Mientras haya alguno, el número de retardos del día es un mínimo. Se resuelven reclasificando el día."
            />
          </FilaKpis>
        </Seccion>
      )}

      {/* ── El horario, nivel por nivel ─────────────────────────────────── */}
      {listo && (
      <Seccion
        titulo="Horario por nivel"
        descripcion="Todos los niveles, siempre. El colegio no tiene por qué usarlos todos."
      >
        {sinConfigurar.length > 0 && (
          <Alert severity="warning">
            <AlertTitle>
              {sinConfigurar.length === NIVELES.length
                ? 'Ningún nivel tiene horario propio'
                : `${sinConfigurar.length} niveles siguen con las horas de fábrica`}
            </AlertTitle>
            {sinConfigurar.map(nombreDeNivel).join(', ')}:{' '}
            {sinConfigurar.length === 1 ? 'usa' : 'usan'} el horario que trae el sistema de serie,
            que nadie del plantel ha revisado. Los retardos se están decidiendo contra él.{' '}
            {puedeEditar
              ? 'Basta con abrirlo y guardar para que conste como decisión del colegio.'
              : 'Administración o dirección pueden revisarlo.'}
          </Alert>
        )}

          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, minmax(0, 1fr))',
                lg: 'repeat(4, minmax(0, 1fr))',
              },
              // Cinco niveles: la última tarjeta no queda sola a medio renglón, ocupa todo el ancho.
              '& > :last-child:nth-of-type(odd)': { gridColumn: { sm: '1 / -1', lg: 'auto' } },
              '& > :last-child:nth-of-type(4n+1)': { gridColumn: { lg: '1 / -1' } },
            }}
          >
            {NIVELES.map((nivel) => {
              const j = porNivel.get(nivel);
              return (
                <TarjetaNivel
                  key={nivel}
                  nivel={nivel}
                  jornada={j}
                  puedeEditar={puedeEditar}
                  onEditar={() => setEditando(nivel)}
                />
              );
            })}
          </Box>
      </Seccion>
      )}

      {/* ── El pasado ───────────────────────────────────────────────────── */}
      {/* Hasta que llega la jornada no se pinta: al crecer las tarjetas empujaba esta sección (CLS 0.67). */}
      {puedeEditar && tenantId && listo && (
        <Seccion
          titulo="Reclasificar el histórico"
          descripcion="Aplicar la jornada de hoy a marcajes ya guardados. Cuenta primero, pide confirmación, y se puede deshacer."
        >
          <Alert severity="warning">
            <AlertTitle>Esto reescribe expedientes, no una vista</AlertTitle>
            Cambiar una hora arriba solo afecta a los pasos de aquí en adelante. Lo de abajo vuelve
            a juzgar pasos que ya ocurrieron: un alumno que constaba puntual en marzo puede pasar a
            retardo. Se hace por periodos y a mano a propósito; nada de esto ocurre solo.
          </Alert>
          <PanelReclasificar
            tenantId={tenantId}
            onCambio={() => {
              void cargarResumen();
            }}
          />
        </Seccion>
      )}

      <FormularioNivel
        jornada={editando ? (porNivel.get(editando) ?? null) : null}
        abierto={editando !== null}
        guardando={guardando}
        onCerrar={() => setEditando(null)}
        onGuardar={(cambios) => void guardar(cambios)}
      />
    </Pagina>
  );
}

/** Un nivel: su ventana, si es decisión del colegio o de fábrica, y desde cuándo. */
function TarjetaNivel({
  nivel,
  jornada,
  puedeEditar,
  onEditar,
}: {
  nivel: NivelEscolar;
  jornada: JornadaEscolar | undefined;
  puedeEditar: boolean;
  onEditar: () => void;
}) {
  return (
    <Card component="section" aria-label={`Jornada de ${nombreDeNivel(nivel)}`}>
      <CardContent>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Typography variant="h4" component="h3">
              {nombreDeNivel(nivel)}
            </Typography>
            {/* La distinción del encargo, y no es cosmética: un retardo
                calculado contra un valor que nadie eligió no es una política
                del colegio, es un valor por omisión con consecuencias. */}
            <Chip
              size="small"
              variant={jornada?.configurada ? 'filled' : 'outlined'}
              color={jornada?.configurada ? 'default' : 'warning'}
              label={jornada?.configurada ? 'Configurada' : 'Horas de fábrica'}
            />
          </Stack>

          {jornada ? (
            <>
              <Box>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Se puede entrar de
                </Typography>
                <Typography variant="h4" component="p" className="ae-cifras">
                  {ventanaLegible(jornada)}
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Después de las {hhmmLegible(jornada.entradaHasta)}, retardo.
                </Typography>
              </Box>

              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                Pasos repetidos:{' '}
                {jornada.antiPassbackMin === 0
                  ? 'se cuentan todos'
                  : `${jornada.antiPassbackMin} min entre dos pasos del mismo sentido`}
                .{/* Sin punto detrás de la fecha: `fechaYHora` acaba en «p.m.», que ya lo lleva. */}
                {jornada.actualizadoEn
                  ? ` Guardada el ${fechaYHora(jornada.actualizadoEn)}`
                  : ' Nunca se ha guardado.'}
              </Typography>

              {puedeEditar && (
                <Box>
                  <Button
                    size="small"
                    startIcon={<EditIcon />}
                    onClick={onEditar}
                    aria-label={`Cambiar la jornada de ${nombreDeNivel(nivel)}`}
                  >
                    Cambiar
                  </Button>
                </Box>
              )}
            </>
          ) : (
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              Sin datos.
            </Typography>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
