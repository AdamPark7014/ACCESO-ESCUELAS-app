'use client';

import * as React from 'react';

/**
 * Un cuadro de búsqueda que vive en la URL sin escribirla en cada tecla.
 *
 * ── El problema que resuelve, medido ──
 *
 * Cinco pantallas del panel guardan sus filtros en la barra de direcciones
 * —`/alumnos?q=martinez&nivel=PRIMARIA`— y eso está bien: el director manda
 * ese enlace por WhatsApp y a quien lo abre le sale la misma lista. Lo que no
 * estaba bien es cómo: el `<TextField>` tomaba su valor de la URL y en cada
 * `onChange` llamaba a `router.replace()`. Una navegación del enrutador de
 * Next **por cada letra**.
 *
 * Medido en el padrón con 400 alumnos, compilación de producción: escribir
 * «martinez» costaba 1.574 ms de tareas largas en el hilo principal. Con la
 * rejilla vacía —o sea, sin pintar una sola fila— seguía costando 564 ms, y
 * eso es el enrutador y nada más. Ocho letras, ocho navegaciones.
 *
 * ── Cómo queda ──
 *
 * El texto que se ve mientras se escribe es estado local, así que responde al
 * instante. La URL se escribe cuando el usuario para, una vez. El enlace que
 * acaba en la barra es el mismo de antes.
 *
 * ── Lo que esto SÍ cambia, y hay que saberlo ──
 *
 * Los resultados tardan `esperaMs` en actualizarse desde la última tecla. Es
 * deliberado: el filtrado cuelga de la URL, así que retrasar la URL retrasa el
 * filtrado, y eso es justamente lo que ahorra el trabajo.
 *
 * ── Por qué 500 ms y no 250 ──
 *
 * Empezó en 250 y **no bastaba**, medido: escribiendo «martinez» a ritmo normal
 * en `/familias`, la URL seguía cambiando cuatro veces. El motivo es que el
 * hueco real entre teclas no es el que teclea la persona, sino ese más lo que
 * tarda la pantalla en repintarse; con la pantalla cargada, el hueco se pasaba
 * de 250 ms y el reloj llegaba a saltar. La espera corta se muerde la cola:
 * cuanto más lenta va la pantalla, más veces dispara.
 *
 * Y cada disparo no es barato. Desde que `q` viaja al servidor, escribir en la
 * URL cuesta **dos** viajes: `router.replace` hace que Next pida su carga RSC
 * (`/familias?q=…&_rsc=…`) y la pantalla pide además `/api/…/familias?q=…`.
 * Ocho letras salían con ocho peticiones.
 *
 * 500 ms es lo normal para una búsqueda que consulta a un servidor, y deja el
 * caso medido en una sola escritura. Quien tenga una lista puramente local y
 * quiera más viveza, que pase un valor menor a propósito.
 *
 * ── Por qué la URL sigue mandando ──
 *
 * Si la dirección cambia por fuera —el botón de atrás, un enlace pegado, o el
 * botón de «quitar filtros» de la propia pantalla— el cuadro tiene que
 * obedecer. Por eso el efecto de sincronía va primero y sin condiciones: la
 * URL es la fuente de verdad y esto es solo un adelanto de lo que va a decir.
 */
export function useBusquedaDiferida(
  /** Lo que dice la URL ahora mismo. */
  valorEnUrl: string,
  /** Cómo se escribe en la URL. Normalmente el `fijar` del gancho de filtros. */
  escribir: (valor: string) => void,
  esperaMs = 500,
): readonly [string, (valor: string) => void] {
  const [texto, setTexto] = React.useState(valorEnUrl);

  // La URL manda: si cambia por fuera, el cuadro la sigue. Cuando el cambio
  // viene de nuestra propia escritura, `valorEnUrl` ya es igual a `texto` y
  // esto no hace nada.
  React.useEffect(() => {
    setTexto(valorEnUrl);
  }, [valorEnUrl]);

  // `escribir` cambia de identidad cada vez que cambia la URL —depende de la
  // cadena de parámetros—, así que este efecto se vuelve a montar tras cada
  // escritura. No es un bucle: al volver, `texto` y `valorEnUrl` ya coinciden
  // y se sale por la primera línea.
  const escribirRef = React.useRef(escribir);
  React.useEffect(() => {
    escribirRef.current = escribir;
  });

  React.useEffect(() => {
    if (texto === valorEnUrl) return;
    const reloj = window.setTimeout(() => escribirRef.current(texto), esperaMs);
    return () => window.clearTimeout(reloj);
  }, [texto, valorEnUrl, esperaMs]);

  return [texto, setTexto] as const;
}
