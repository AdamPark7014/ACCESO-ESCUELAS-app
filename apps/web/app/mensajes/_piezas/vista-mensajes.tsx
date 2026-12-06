'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Box, Button, Stack } from '@mui/material';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { EstadoError, EstadoVacio, FilasEsqueleto } from '../../../components/ui';
import {
  conversacionesApi,
  type Contacto,
  type ContactosDisponibles,
  type ConversacionDeLista,
} from '../../../lib/api-mensajes';
import { BandejaDeConversaciones, SelectorDeContactos } from './bandeja-conversaciones';
import { Conversacion } from './conversacion';
import { armarHref, enlaceDeConversacion, type ConsultaDeMensajes } from './consulta';
import { hayMasPaginas, unirPaginas } from './conversaciones';
import { marcarAperturaDesdeLaLista, volverALaLista } from './comunes';
import { useSondeo } from './sondeo';
import type { LadoDeMensajes } from './vistas';

/**
 * La pestaña «Mensajes»: la lista de conversaciones y la conversación abierta.
 *
 *  · Escritorio: dos columnas (lista a la izquierda, conversación a la derecha), cada una con su propio desplazamiento.
 *  · Teléfono (menos de 768 px): dos pantallas. La lista, y encima de ella la conversación a pantalla completa con el
 *    botón de volver; el atrás del navegador hace lo mismo.
 *
 * La conversación abierta vive en la dirección (`?c=<id>`), para que un aviso de la campana la abra y para que
 * recargar no pierda el sitio. Un contacto sin conversación abre un borrador (`?para=<contacto>`) que se vuelve
 * conversación al mandar el primer mensaje.
 */

const SONDEO_LISTA_MS = 30_000;
/** Las páginas de la lista las decide el servidor; cuando no dice cuántas, 30. */
const POR_PAGINA_SUPUESTO = 30;

export interface PropsVistaMensajes {
  tenantId: string;
  lado: Exclude<LadoDeMensajes, null>;
  consulta: ConsultaDeMensajes;
  telefono: boolean;
}

export function VistaMensajes({ tenantId, lado, consulta, telefono }: PropsVistaMensajes) {
  const router = useRouter();

  /* ── La lista ─────────────────────────────────────────────────────── */
  const [items, setItems] = React.useState<ConversacionDeLista[] | null>(null);
  const [errorLista, setErrorLista] = React.useState<unknown>(null);
  const [cargandoMas, setCargandoMas] = React.useState(false);
  const [errorMas, setErrorMas] = React.useState<unknown>(null);
  const [total, setTotal] = React.useState(0);
  const paginaRef = React.useRef(1);
  const porPaginaRef = React.useRef(POR_PAGINA_SUPUESTO);
  const itemsRef = React.useRef<ConversacionDeLista[] | null>(null);
  itemsRef.current = items;

  /** Trae la primera página y la une con lo que ya había (la lista no salta ni pierde las páginas siguientes). */
  const recargar = React.useCallback(
    async (enSilencio: boolean) => {
      if (!enSilencio) {
        setErrorLista(null);
        setItems(null);
      }
      try {
        const r = await conversacionesApi.lista(tenantId, 1);
        porPaginaRef.current = r.porPagina || POR_PAGINA_SUPUESTO;
        setTotal(r.total);
        setErrorLista(null);
        setItems((actual) => {
          if (enSilencio && actual) return unirPaginas(r.items, actual.filter((c) => !r.items.some((n) => n.id === c.id)));
          paginaRef.current = 1;
          return r.items;
        });
      } catch (e) {
        // Un fallo del refresco en silencio no tapa la lista que ya se ve; el primero sí se enseña.
        if (!enSilencio) setErrorLista(e);
      }
    },
    [tenantId],
  );

  React.useEffect(() => {
    void recargar(false);
  }, [recargar]);

  const alCambiar = React.useCallback(() => void recargar(true), [recargar]);
  useSondeo(alCambiar, SONDEO_LISTA_MS);

  const verMas = async () => {
    setCargandoMas(true);
    setErrorMas(null);
    try {
      const siguiente = paginaRef.current + 1;
      const r = await conversacionesApi.lista(tenantId, siguiente);
      paginaRef.current = siguiente;
      setTotal(r.total);
      setItems((actual) => unirPaginas(actual ?? [], r.items));
    } catch (e) {
      setErrorMas(e);
    } finally {
      setCargandoMas(false);
    }
  };

  const hayMas =
    items !== null && hayMasPaginas({ pagina: paginaRef.current, porPagina: porPaginaRef.current, total }) && items.length < total;

  /* ── Los contactos («Nuevo mensaje») ──────────────────────────────── */
  const [contactos, setContactos] = React.useState<ContactosDisponibles | null>(null);
  const [errorContactos, setErrorContactos] = React.useState<unknown>(null);
  const [selectorAbierto, setSelectorAbierto] = React.useState(false);

  const cargarContactos = React.useCallback(async () => {
    setErrorContactos(null);
    try {
      setContactos(await conversacionesApi.contactos(tenantId));
    } catch (e) {
      setErrorContactos(e);
    }
  }, [tenantId]);

  // Un borrador por dirección (`?para=`) necesita saber quién es esa persona.
  const necesitaContactos = Boolean(consulta.contactoId) && !consulta.conversacionId;
  React.useEffect(() => {
    if (necesitaContactos && contactos === null && errorContactos == null) void cargarContactos();
  }, [necesitaContactos, contactos, errorContactos, cargarContactos]);

  const abrirSelector = () => {
    setSelectorAbierto(true);
    void cargarContactos();
  };

  /* ── Qué está abierto ─────────────────────────────────────────────── */
  // Cuando un borrador se vuelve conversación la dirección cambia de `?para=` a `?c=`, pero la pantalla es la
  // misma: se conserva la llave de montaje para que no se vuelva a montar (y no se pierda el cursor ni el scroll).
  const aliasRef = React.useRef<{ id: string; clave: string } | null>(null);
  const contactoDelBorrador: Contacto | null = React.useMemo(
    () => (consulta.contactoId ? (contactos?.contactos.find((c) => c.id === consulta.contactoId) ?? null) : null),
    [consulta.contactoId, contactos],
  );

  const claveDeMontaje = consulta.conversacionId
    ? aliasRef.current?.id === consulta.conversacionId
      ? aliasRef.current.clave
      : consulta.conversacionId
    : consulta.contactoId
      ? `para-${consulta.contactoId}`
      : null;

  const previa = React.useMemo(
    () => (consulta.conversacionId ? (items?.find((c) => c.id === consulta.conversacionId)?.contraparte ?? null) : null),
    [consulta.conversacionId, items],
  );

  // Un contacto que ya tiene conversación no abre borrador: abre la conversación.
  React.useEffect(() => {
    if (consulta.conversacionId || !consulta.contactoId || !contactoDelBorrador?.conversacionId) return;
    router.replace(enlaceDeConversacion(contactoDelBorrador.conversacionId), { scroll: false });
  }, [consulta.conversacionId, consulta.contactoId, contactoDelBorrador, router]);

  const elegirContacto = (c: Contacto) => {
    setSelectorAbierto(false);
    if (telefono) marcarAperturaDesdeLaLista();
    const href = c.conversacionId ? enlaceDeConversacion(c.conversacionId) : armarHref({ contactoId: c.id });
    if (telefono) router.push(href, { scroll: false });
    else router.replace(href, { scroll: false });
  };

  const volver = () => volverALaLista(router, armarHref());

  const alCrearse = (id: string) => {
    aliasRef.current = { id, clave: claveDeMontaje ?? id };
    router.replace(enlaceDeConversacion(id), { scroll: false });
    void recargar(true);
  };

  const alOcultarse = () => {
    router.replace(armarHref(), { scroll: false });
    void recargar(true);
  };

  const hayAbierta = claveDeMontaje !== null;
  const borradorSinResolver = !consulta.conversacionId && Boolean(consulta.contactoId) && !contactoDelBorrador;

  /* ── Lo que va en el panel de la conversación ─────────────────────── */
  let panel: React.ReactNode = null;
  if (hayAbierta && !borradorSinResolver) {
    panel = (
      <Conversacion
        key={claveDeMontaje}
        tenantId={tenantId}
        conversacionId={consulta.conversacionId}
        contacto={consulta.conversacionId ? null : contactoDelBorrador}
        previa={previa}
        telefono={telefono}
        onVolver={volver}
        onCambio={alCambiar}
        onCreada={alCrearse}
        onOculta={alOcultarse}
      />
    );
  } else if (borradorSinResolver) {
    panel = (
      <Box sx={{ border: '1px solid var(--ae-borde)', borderRadius: 'var(--ae-radio-lg)', bgcolor: 'var(--ae-superficie)', p: 2 }}>
        {errorContactos != null ? (
          <EstadoError error={errorContactos} onReintentar={() => void cargarContactos()} />
        ) : contactos === null ? (
          <FilasEsqueleto n={3} alto={56} />
        ) : (
          <EstadoVacio
            enTarjeta={false}
            icono={<ChatBubbleOutlineIcon />}
            titulo="No encontré a esa persona"
            descripcion="Puede que ya no sea una de tus familias o que el enlace esté incompleto. Elige a alguien de la lista."
            accion={
              <Stack direction="row" spacing={1} justifyContent="center">
                <Button variant="outlined" onClick={volver}>
                  Volver a la lista
                </Button>
                <Button variant="contained" startIcon={<EditOutlinedIcon />} onClick={abrirSelector}>
                  Nuevo mensaje
                </Button>
              </Stack>
            }
          />
        )}
      </Box>
    );
  }

  return (
    <>
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          alignItems: 'stretch',
          gridTemplateColumns: telefono ? 'minmax(0, 1fr)' : 'minmax(300px, 380px) minmax(0, 1fr)',
          // En escritorio las dos columnas llenan el alto de la ventana (menos el encabezado de la pantalla) y
          // cada una se desplaza por dentro; en el teléfono la lista es una página normal.
          height: telefono ? 'auto' : 'clamp(520px, calc(100dvh - 280px), 920px)',
        }}
      >
        <Box
          // En el teléfono, con una conversación abierta la lista se oculta (display: none la saca también del
          // orden de tabulación y del lector de pantalla) pero sigue montada: al volver está donde estaba.
          sx={{ minHeight: 0, minWidth: 0, display: telefono && hayAbierta ? 'none' : 'block', height: telefono ? 'auto' : '100%' }}
        >
          <BandejaDeConversaciones
            items={items}
            error={errorLista}
            onReintentar={() => void recargar(false)}
            seleccionadaId={consulta.conversacionId}
            telefono={telefono}
            hayMas={hayMas}
            cargandoMas={cargandoMas}
            errorMas={errorMas}
            onMas={() => void verMas()}
            onNueva={abrirSelector}
            hrefDe={enlaceDeConversacion}
          />
        </Box>

        {!telefono && (
          <Box sx={{ minHeight: 0, minWidth: 0, height: '100%' }}>
            {panel ?? (
              <Box
                sx={{
                  height: '100%',
                  border: '1px solid var(--ae-borde)',
                  borderRadius: 'var(--ae-radio-lg)',
                  bgcolor: 'var(--ae-superficie)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <EstadoVacio
                  enTarjeta={false}
                  icono={<ChatBubbleOutlineIcon />}
                  titulo="Elige una conversación"
                  descripcion={
                    lado === 'DOCENTE'
                      ? 'Abre una conversación de la lista o escríbele a la familia de uno de tus alumnos.'
                      : 'Abre una conversación de la lista o escríbele a uno de los maestros de tus hijos.'
                  }
                  accion={
                    <Button variant="contained" startIcon={<EditOutlinedIcon />} onClick={abrirSelector}>
                      Nuevo mensaje
                    </Button>
                  }
                />
              </Box>
            )}
          </Box>
        )}
      </Box>

      {/* En el teléfono la conversación está fuera de la rejilla: es una capa fija a pantalla completa. */}
      {telefono && panel}

      <SelectorDeContactos
        abierto={selectorAbierto}
        lado={lado}
        telefono={telefono}
        datos={contactos}
        error={errorContactos}
        onReintentar={() => void cargarContactos()}
        onCerrar={() => setSelectorAbierto(false)}
        onElegir={elegirContacto}
      />
    </>
  );
}
