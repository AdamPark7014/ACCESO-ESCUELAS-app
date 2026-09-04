'use client';

import * as React from 'react';
import { normalizarError } from '../../lib/api';

/**
 * Sondeo educado: la caseta se refresca sola sin tirar la API abajo.
 *
 * ── Por qué un sondeo y no un canal en vivo ──
 *
 * No hay websocket ni SSE en el API, y no lo voy a inventar desde una
 * pantalla. Lo que hay es `GET /accesos/eventos`, que responde rápido porque
 * lee de nuestra base y no gasta cuota de Hikvision. Así que se pregunta cada
 * pocos segundos, como haría una persona mirando el monitor.
 *
 * ── Las cuatro reglas que hacen que esto no sea un problema ──
 *
 * 1. **Nunca dos peticiones a la vez.** El siguiente reloj se arma cuando la
 *    respuesta anterior YA llegó (`setTimeout` encadenado, no `setInterval`).
 *    Con `setInterval` y una respuesta lenta se acumulan peticiones en vuelo
 *    y el navegador acaba disparando ráfagas justo cuando la red va mal, que
 *    es cuando menos conviene.
 * 2. **Pestaña oculta, sondeo parado.** El monitor de la caseta está encendido
 *    todo el día; si alguien deja la pestaña detrás de otra durante seis
 *    horas, eso son 4,300 peticiones que nadie mira. Al volver se refresca de
 *    inmediato, así que el guardia nunca ve datos viejos.
 * 3. **Un error sin remedio detiene el reloj.** Si la respuesta es «no tienes
 *    permiso» o «tu sesión expiró», repetirla cada cinco segundos no la va a
 *    arreglar: solo llena la bitácora de fallos idénticos. Los errores de red
 *    y los del servidor sí se reintentan, porque esos sí se curan solos.
 * 4. **El presupuesto es 120 peticiones por minuto y por IP**, contando las de
 *    todas las pestañas del colegio. A 5 s son 12/min por pantalla abierta.
 *    Bajar el intervalo aquí se nota en la puerta de al lado.
 */

export interface EstadoSondeo<T> {
  datos: T | null;
  /** Solo la primera carga. Los refrescos posteriores no vacían la pantalla. */
  cargandoPrimeraVez: boolean;
  /** true mientras hay una petición en vuelo, sea la primera o la número mil. */
  refrescando: boolean;
  error: unknown;
  /** Cuándo llegó la última respuesta buena. `null` hasta la primera. */
  actualizadoEn: Date | null;
  /** Por qué está parado, para poder decirlo en pantalla. */
  motivoPausa: 'pestaña-oculta' | 'error' | null;
  refrescar: () => void;
}

export function useSondeo<T>(
  cargar: () => Promise<T>,
  opciones: { cadaMs: number; habilitado?: boolean },
): EstadoSondeo<T> {
  const { cadaMs } = opciones;
  const habilitado = opciones.habilitado ?? true;

  const [datos, setDatos] = React.useState<T | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [actualizadoEn, setActualizadoEn] = React.useState<Date | null>(null);
  const [refrescando, setRefrescando] = React.useState(false);
  const [primeraHecha, setPrimeraHecha] = React.useState(false);
  const [motivoPausa, setMotivoPausa] = React.useState<'pestaña-oculta' | 'error' | null>(null);

  // La función de carga va en una ref para que quien llame pueda escribirla en
  // línea (`() => caseta.pasos()`) sin que cada render reinicie el reloj.
  const cargarRef = React.useRef(cargar);
  cargarRef.current = cargar;

  const relojRef = React.useRef<number | null>(null);
  const enVueloRef = React.useRef(false);
  const vivoRef = React.useRef(true);
  // Cuando esto se pone en true el reloj no se vuelve a armar solo: hace falta
  // que una persona toque «Actualizar».
  const detenidoRef = React.useRef(false);

  const cancelarReloj = React.useCallback(() => {
    if (relojRef.current !== null) {
      window.clearTimeout(relojRef.current);
      relojRef.current = null;
    }
  }, []);

  const pedirAhora = React.useCallback(
    async (rearmar: boolean) => {
      // Dos guardas: ni dos peticiones simultáneas, ni una petición después de
      // que la pantalla se haya ido.
      if (enVueloRef.current || !vivoRef.current) return;
      enVueloRef.current = true;
      setRefrescando(true);
      try {
        const r = await cargarRef.current();
        if (!vivoRef.current) return;
        setDatos(r);
        setError(null);
        setActualizadoEn(new Date());
        detenidoRef.current = false;
        setMotivoPausa(null);
      } catch (e) {
        if (!vivoRef.current) return;
        setError(e);
        // Permiso, sesión y consentimiento no se arreglan repitiendo.
        if (!normalizarError(e).reintentable) {
          detenidoRef.current = true;
          setMotivoPausa('error');
        }
      } finally {
        enVueloRef.current = false;
        if (vivoRef.current) {
          setRefrescando(false);
          setPrimeraHecha(true);
          const visible = document.visibilityState === 'visible';
          if (rearmar && visible && !detenidoRef.current) {
            cancelarReloj();
            relojRef.current = window.setTimeout(() => void pedirAhora(true), cadaMs);
          } else if (!visible) {
            setMotivoPausa('pestaña-oculta');
          }
        }
      }
    },
    [cadaMs, cancelarReloj],
  );

  React.useEffect(() => {
    vivoRef.current = true;
    if (!habilitado) return;

    // Primera carga inmediata: la caseta no puede empezar con cinco segundos
    // de pantalla en blanco.
    void pedirAhora(true);

    const alCambiarVisibilidad = () => {
      if (document.visibilityState === 'visible') {
        setMotivoPausa(null);
        // Volver a la pestaña es la señal más clara de «quiero ver esto
        // ahora»: se refresca sin esperar al reloj.
        if (!detenidoRef.current) void pedirAhora(true);
      } else {
        cancelarReloj();
        setMotivoPausa('pestaña-oculta');
      }
    };

    document.addEventListener('visibilitychange', alCambiarVisibilidad);
    return () => {
      vivoRef.current = false;
      cancelarReloj();
      document.removeEventListener('visibilitychange', alCambiarVisibilidad);
    };
  }, [habilitado, pedirAhora, cancelarReloj]);

  const refrescar = React.useCallback(() => {
    detenidoRef.current = false;
    setMotivoPausa(null);
    cancelarReloj();
    void pedirAhora(true);
  }, [cancelarReloj, pedirAhora]);

  return {
    datos,
    cargandoPrimeraVez: habilitado && !primeraHecha,
    refrescando,
    error,
    actualizadoEn,
    motivoPausa,
    refrescar,
  };
}

/**
 * «Hace 3 s», en vivo.
 *
 * Vive en su propio hook —y se usa en su propio componente— para que el
 * segundero no obligue a repintar la lista de pases entera cada segundo.
 */
export function useSegundosDesde(instante: Date | null): number | null {
  const [, tic] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => {
    const reloj = window.setInterval(tic, 1000);
    return () => window.clearInterval(reloj);
  }, []);

  if (!instante) return null;
  return Math.max(0, Math.floor((Date.now() - instante.getTime()) / 1000));
}
