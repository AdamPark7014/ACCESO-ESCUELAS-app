/**
 * La bitácora, traducida del idioma del servidor.
 *
 * Cada renglón guarda una `accion` con la forma `controlador.metodo`
 * (`portalfamilia.marcarLeida`) o un nombre puesto a mano con `@Auditar`
 * (`accesos.abrir`). Son nombres de código: útiles para quien lee el
 * repositorio, ilegibles para quien audita el plantel.
 *
 * Aquí se traducen las que existen y se humaniza el resto, porque la lista
 * crece sola: cualquier método POST/PATCH/DELETE nuevo aparece en la bitácora
 * sin que nadie lo dé de alta en ningún sitio. Una acción sin traducir tiene
 * que verse razonable, no rota.
 */

const NOMBRE: Record<string, string> = {
  'auth.login': 'Entrada al panel',
  /* El guion NO es un error, aunque lo parezca al lado de `crearCurso`.
     Hay dos formas de nombrar una acción y aquí conviven las dos:
       · `@Auditar('auth.cambiar-password')` — nombre puesto a mano, gana.
       · sin decorador — el interceptor compone `controlador.metodo` con el
         método tal cual se llama en TypeScript, y de ahí salen los camellos.
     Las trece con nombre a mano están en `grep -rn "@Auditar('" apps/api`.
     Antes de "corregir" una clave a camello, mira si tiene decorador: si lo
     tiene, la renombras a algo que no casa con nada y la acción pierde su
     etiqueta Y su gravedad. */
  'auth.cambiar-password': 'Cambio de la propia contraseña',
  'seguridad.acceso-denegado': 'Intento rechazado por falta de permiso',
  'seguridad.no-autenticado': 'Intento sin sesión válida',

  'accesos.abrir': 'Apertura de puerta a distancia',
  'accesos.leer-clave-bluetooth': 'Lectura de la clave Bluetooth de una puerta',

  'usuarios.crear': 'Alta de una cuenta del panel',
  'usuarios.actualizar': 'Cambio de nombre, rol o acceso de una cuenta',
  'usuarios.desactivar': 'Cuenta desactivada',
  'usuarios.restablecer-password': 'Contraseña restablecida por administración',

  'visitas.crear': 'Pase de visita emitido',
  'visitas.cancelar': 'Pase de visita cancelado',

  'plataforma.sincronizar': 'Inventario de puertas copiado desde Hik-Connect',
  'plataforma.puerta.sentido': 'Cambio de sentido de una puerta',

  'marca.actualizar': 'Cambio de la imagen del colegio',

  'escuela.qr-alumno': 'Credencial QR emitida a un alumno',
  'escuela.proyectar': 'Marcajes del torniquete registrados como asistencia',
  'escuela.crearAlumno': 'Alta de alumno',
  'escuela.otorgar': 'Autorización del tutor registrada en ventanilla',
  'escuela.enrolar': 'Rostro enrolado en Hik-Connect',
  'escuela.emitir': 'Cargos del ciclo emitidos a las familias',
  'escuela.asignarNivelAcceso': 'Puertas asignadas a un alumno',
  'escuela.quitarNivelAcceso': 'Puertas retiradas a un alumno',
  'escuela.espejarNivelesAcceso': 'Grupos de puertas copiados desde Hik-Connect',

  'pagos.checkout': 'Cobro iniciado en la pasarela',
  'pagos.condonar': 'Cargo condonado por el colegio',
  'pagoswebhook.stripe': 'Aviso de cobro recibido de la pasarela de tarjeta',
  'pagoswebhook.mercadopago': 'Aviso de cobro recibido de Mercado Pago',

  'calificaciones.upsert': 'Calificación capturada o corregida',
  'calificaciones.publicar': 'Boletas del periodo publicadas a las familias',

  'aula.crearCurso': 'Alta de materia',
  'aula.crearTarea': 'Alta de tarea',
  'aula.agregarMaterial': 'Material de consulta agregado a una materia',
  'aula.comentar': 'Comentario publicado en el hilo de una tarea',
  'aula.entregar': 'Entrega registrada por una familia',
  'aula.crearEvento': 'Alta de evento en el calendario',
  'aula.crearRubrica': 'Alta de rúbrica de evaluación',
  'aula.agregarCriterio': 'Criterio agregado a una rúbrica',

  'resumen.sembrarRecordatorios': 'Recordatorios del plantel generados',
  'webhook.recibir': 'Aviso recibido de Hik-Connect',

  'familias.crear': 'Alta de familia',
  'familias.crearTutor': 'Alta de tutor y de su cuenta de familia',
  'familias.vincular': 'Tutor vinculado a un alumno',

  'privacidad.presentar': 'Solicitud de privacidad registrada',
  'privacidad.tramite': 'Solicitud de privacidad puesta en trámite',
  'privacidad.prorroga': 'Plazo de una solicitud ampliado',
  'privacidad.resolver': 'Solicitud de privacidad concedida o negada',
  'privacidad.ejecutar': 'Solicitud de privacidad ejecutada',

  'portalfamilia.marcarLeida': 'Un tutor marcó un aviso como leído',
  'portalfamilia.otorgar': 'Un tutor dio su autorización desde el portal',
  'portalfamilia.revocar': 'Un tutor retiró su autorización desde el portal',

  'bitacora.purga': 'Purga programada de la bitácora',
};

/** «portalfamilia.marcarLeida» → «Portal de familia · marcar leída». */
function humanizar(accion: string): string {
  const [familia, ...resto] = accion.split('.');
  const cola = resto
    .join(' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .toLowerCase();
  const nombreFamilia = FAMILIAS.find((f) => f.prefijo === familia)?.etiqueta ?? familia;
  return cola ? `${nombreFamilia} · ${cola}` : nombreFamilia;
}

export function accionLegible(accion: string): string {
  return NOMBRE[accion] ?? humanizar(accion);
}

/**
 * Las familias de acciones, para el filtro.
 *
 * El servidor compara `accion` por PREFIJO (`startsWith`), así que elegir
 * «Puertas» manda `accesos` y trae `accesos.abrir` y todo lo que cuelgue de
 * ahí. Los prefijos salen del nombre de cada controlador; si aparece uno nuevo
 * y no está aquí, se sigue viendo en la tabla, solo que no se puede filtrar
 * por él desde el desplegable.
 */
export const FAMILIAS: Array<{ prefijo: string; etiqueta: string }> = [
  { prefijo: 'auth', etiqueta: 'Entradas y contraseñas' },
  { prefijo: 'seguridad', etiqueta: 'Intentos rechazados' },
  { prefijo: 'accesos', etiqueta: 'Puertas' },
  { prefijo: 'usuarios', etiqueta: 'Cuentas del panel' },
  { prefijo: 'visitas', etiqueta: 'Pases de visita' },
  { prefijo: 'privacidad', etiqueta: 'Solicitudes de privacidad' },
  { prefijo: 'plataforma', etiqueta: 'Inventario y Hik-Connect' },
  { prefijo: 'escuela', etiqueta: 'Padrón, asistencia y credenciales' },
  { prefijo: 'familias', etiqueta: 'Familias y tutores' },
  { prefijo: 'portalfamilia', etiqueta: 'Portal de familia' },
  { prefijo: 'aula', etiqueta: 'Aula y tareas' },
  { prefijo: 'calificaciones', etiqueta: 'Calificaciones y boletas' },
  { prefijo: 'pagos', etiqueta: 'Cobranza y pagos' },
  { prefijo: 'marca', etiqueta: 'Imagen del colegio' },
  { prefijo: 'bitacora', etiqueta: 'La propia bitácora' },
];

/* ── Gravedad ────────────────────────────────────────────────────────────── */

export type Gravedad = 'fallo' | 'sensible' | 'normal';

/**
 * Qué merece la vista.
 *
 * Rojo lo que no salió. Ámbar lo que sí salió pero cambia quién entra o qué
 * puerta se abre — es lo que se revisa cuando algo pasa. Gris el resto.
 */
export function gravedadDe(e: { exito: boolean; accion: string }): Gravedad {
  if (!e.exito) return 'fallo';
  const sensible =
    e.accion.startsWith('accesos.') ||
    e.accion.startsWith('usuarios.') ||
    e.accion.startsWith('privacidad.') ||
    e.accion.startsWith('visitas.') ||
    e.accion === 'auth.cambiar-password' ||
    /* Estas tres se añadieron con criterio, no por completar la lista.
       Otorgar y enrolar escriben la autorización del tutor y la plantilla
       biométrica de un menor: son la columna vertebral del expediente que el
       colegio enseña si pregunta el INAI, y en gris no se encuentran.
       Condonar cancela dinero que alguien debía. */
    e.accion === 'escuela.otorgar' ||
    e.accion === 'escuela.enrolar' ||
    e.accion === 'pagos.condonar';
  return sensible ? 'sensible' : 'normal';
}

export const COLOR_GRAVEDAD: Record<Gravedad, string> = {
  fallo: 'var(--ae-acceso-denegado)',
  sensible: 'var(--ae-acceso-retardo)',
  normal: 'var(--ae-texto-tenue)',
};

/* ── Resultado ───────────────────────────────────────────────────────────── */

/**
 * El código HTTP, dicho en castellano.
 *
 * En una bitácora de seguridad el código importa —403 y 404 son dos historias
 * distintas— pero «403» no se lo dice a nadie. Se enseña la frase y el número
 * queda en el detalle técnico.
 */
export function resultadoLegible(codigo: number, exito: boolean): string {
  if (exito) return 'Se hizo';
  switch (codigo) {
    case 400:
      return 'Datos rechazados';
    case 401:
      return 'Sin sesión válida';
    case 403:
      return 'Sin permiso';
    case 404:
      return 'No existe';
    case 409:
      return 'Chocaba con algo ya guardado';
    case 429:
      return 'Demasiadas peticiones seguidas';
    case 502:
    case 503:
      return 'Falló Hik-Connect';
    default:
      return codigo >= 500 ? 'Falló el sistema del colegio' : 'No se hizo';
  }
}

/* ── Fechas ──────────────────────────────────────────────────────────────── */

/**
 * «2026-09-04» + fin de día → ISO 8601 con el desfase local.
 *
 * El DTO exige ISO 8601 y el servidor compara contra `ocurrioEn`, que es un
 * instante. Mandar la fecha pelada la interpretaría como medianoche UTC y en
 * México eso recorta seis horas del día que el usuario acaba de elegir.
 */
export function aIsoConOffset(fecha: string, extremo: 'inicio' | 'fin'): string {
  const d = new Date(`${fecha}T${extremo === 'inicio' ? '00:00:00' : '23:59:59'}`);
  const min = -d.getTimezoneOffset();
  const signo = min >= 0 ? '+' : '-';
  const p = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return (
    `${fecha}T${extremo === 'inicio' ? '00:00:00' : '23:59:59'}` +
    `${signo}${p(min / 60)}:${p(min % 60)}`
  );
}

/**
 * El reloj del panel es de 24 horas, en las nueve pantallas.
 *
 * No es gusto: la caseta y los pases de visita ya lo eran, y una bitácora que
 * dice «3:40 p.m.» del mismo paso que el tablero de caseta llama «15:40» es
 * una bitácora que no se puede cruzar con nada. Además «12:05 a.m.» es la
 * hora que todo el mundo lee mal, y aquí se audita a qué hora se abrió una
 * puerta.
 *
 * El año va incluso en el formato corto: esta pantalla filtra por rangos de
 * fecha arbitrarios, y «4 sep, 15:40:12» no dice de qué ciclo escolar es.
 */
export function cuandoLegible(iso: string): string {
  return new Date(iso).toLocaleString('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function cuandoCompleto(iso: string): string {
  return new Date(iso).toLocaleString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}
