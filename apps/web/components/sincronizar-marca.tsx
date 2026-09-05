'use client';

import * as React from 'react';
import { boletasEscolares } from '../lib/api';
import { useUsuario } from './sesion-guard';
import { useMarcaColegio } from './contexto-marca';

/**
 * Trae la marca del colegio y la publica en el tema. No pinta nada.
 *
 * Se monta **dentro** de `SesionGuard`, que es el primer sitio donde se sabe a
 * qué plantel pertenece quien entró, y escribe hacia arriba por contexto.
 *
 * ── Por qué el color llega tarde y por qué da igual ──
 *
 * La marca no puede venir en el primer pintado: el manifiesto y el layout son
 * estáticos, y el navegador pide el manifiesto **sin sesión** (ver
 * `app/manifest.ts`). Así que la aplicación arranca con el azul institucional
 * y se reviste cuando la respuesta llega. Es un parpadeo de una vez por
 * sesión y solo en los colegios que configuraron color propio.
 *
 * Lo que NO se hace es esperar a la marca para pintar. Bloquear la interfaz
 * entera por un color sería cambiar un parpadeo por una pantalla en blanco.
 *
 * Si la petición falla se ignora en silencio, a propósito: quedarse con el
 * azul base es un desperfecto cosmético, y un aviso rojo de «no se pudo cargar
 * la marca» delante de un director en una demo es peor que el desperfecto.
 */
export function SincronizarMarcaDelColegio() {
  const usuario = useUsuario();
  const { aplicar } = useMarcaColegio();
  const tenantId = usuario?.tenantId ?? null;

  React.useEffect(() => {
    if (!tenantId) return;
    let vigente = true;

    // Vive en `boletasEscolares` porque la boleta impresa fue quien primero
    // necesitó el membrete. El endpoint es del plantel, no de las boletas.
    boletasEscolares
      .marca(tenantId)
      .then((m) => {
        if (!vigente) return;
        aplicar({
          // `null` es «no lo configuró», y el tema espera `undefined` para
          // quedarse con el color base. Traducir aquí evita que cada
          // consumidor tenga que acordarse de la diferencia.
          color: m.marcaColorPrimario ?? undefined,
          logo: m.marcaLogoUrl ?? undefined,
          // El nombre corto es el que cabe en la cabecera del menú; el largo
          // es la razón social y desborda. Si no hay corto, se usa el largo.
          nombre: m.marcaNombreCorto ?? m.nombre ?? undefined,
        });
      })
      .catch(() => {});

    return () => {
      vigente = false;
    };
  }, [tenantId, aplicar]);

  return null;
}
