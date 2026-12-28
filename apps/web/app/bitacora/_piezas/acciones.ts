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

import { limiteDelDiaEscolar, selloDeTiempo, selloDeTiempoLargo } from '../../../lib/reloj';

const NOMBRE: Record<string, string> = {
  'auth.login': 'Entrada al panel',
  'consola.soporte': 'Entrada de soporte desde la consola central',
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

  'expediente.leer': 'Consulta del expediente de un alumno',
  'justificante.registrar': 'Justificante registrado',
  'justificante.aprobar': 'Justificante aprobado',
  'justificante.rechazar': 'Justificante rechazado',
  'justificante.quitar': 'Justificante retirado',
  'justificante.comprobante.subir': 'Comprobante de un justificante subido',
  'justificante.comprobante.leer': 'Consulta del comprobante de un justificante',
  'asistencia.manual': 'Entrada marcada a mano',
  'alertas-acceso.atender': 'Alerta de acceso atendida',
  'alertas-acceso.atender-todas': 'Alertas de acceso atendidas en bloque',
  'reglas-acceso.crear': 'Alta de una regla de acceso',
  'reglas-acceso.desde-plantilla': 'Regla de acceso creada desde una plantilla',
  'reglas-acceso.actualizar': 'Cambio de una regla de acceso',
  'reglas-acceso.eliminar': 'Regla de acceso eliminada',
  'inasistencia.ejecutar': 'Avisos de inasistencia mandados a las familias',
  'inasistencia.candados.guardar': 'Cambio de los lectores que se ignoran',
  'inasistencia.calendario.sembrar': 'Días sin clases cargados',
  'inasistencia.resultado': 'Revisión de quién no llegó',
  'avisos.cola.reintentar': 'Aviso vuelto a enviar',
  'avisos.preferencias.guardar': 'Una familia cambió por dónde le avisan',
  'avisos.preferencias.restablecer': 'Una familia volvió a los avisos de siempre',
  'avisos.resumen-diario.ejecutar': 'Resumen del día enviado',
  'avisos.despacho': 'Envío de avisos pendientes',
  'auth.login-fallido': 'Intento de entrar con contraseña equivocada',
  'auth.fijar-password': 'Contraseña creada por su dueño',
  'auth.invitar': 'Invitación enviada',
  'auth.invitar-lote': 'Invitaciones enviadas en bloque',
  'auth.invitacion-enviada': 'Invitación enviada',
  'auth.invitacion-lote': 'Invitaciones enviadas en bloque',
  'auth.recuperar-solicitud': 'Solicitud para recuperar la contraseña',
  'auth.recuperar-enviado': 'Correo para recuperar la contraseña enviado',
  'auth.2fa-iniciar': 'Verificación en dos pasos iniciada',
  'auth.2fa-confirmar': 'Verificación en dos pasos activada',
  'auth.2fa-desactivar': 'Verificación en dos pasos desactivada',
  'auth.2fa-respaldo-regenerar': 'Códigos de respaldo nuevos',
  'estructura.ciclo-crear': 'Alta de ciclo escolar',
  'estructura.ciclo-editar': 'Cambio de un ciclo escolar',
  'estructura.ciclo-activar': 'Ciclo escolar puesto en marcha',
  'estructura.ciclo-cerrar': 'Ciclo escolar cerrado',
  'estructura.grupo-crear': 'Alta de grupo',
  'estructura.grupo-editar': 'Cambio de un grupo',
  'estructura.grupo-archivar': 'Grupo archivado',
  'estructura.grupo-restaurar': 'Grupo recuperado',
  'asistente.alumnos.importar': 'Alumnos cargados desde Excel',
  'asistente.personal.importar': 'Personal cargado desde Excel',
  'asistente.estructura.crear': 'Niveles y grupos creados con el asistente',
  'alcance.asignar': 'Nivel asignado a una dirección',
  'alcance.terminar': 'Nivel retirado a una dirección',
  'escuela.hik-connect.reintentar-retiros': 'Bajas en los torniquetes vueltas a intentar',
  'escuela.hik-connect.retiro-a-mano': 'Baja en los torniquetes hecha a mano',
  'eventos.purga': 'Limpieza programada de pasos antiguos',

  'visitas.consumir': 'Pase de visita usado',
  'visitas.reintentar': 'Código de una visita pedido otra vez',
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

  /* ── Lo que llegó con la segunda oleada (5-sep-2026) ──────────────────
     Cuidado con la mezcla de guiones y camellos: no es descuido. Las que
     llevan `@Auditar('...')` en el controlador van con el nombre puesto a
     mano; el resto las compone el interceptor como `controlador.metodo`.
     Antes de "corregir" una, mira si tiene decorador. */

  // La jornada decide qué paso es retardo: cambiarla reescribe la puntualidad
  // de todo un plantel, y reclasificar toca el histórico entero.
  'jornada.actualizar': 'Cambio del horario de entrada de un nivel',
  'jornada.reclasificar': 'Asistencia reclasificada con el horario nuevo',
  'jornada.reclasificar-deshacer': 'Reclasificación de asistencia deshecha',

  // Abrir el portal a un tutor es crear una credencial de acceso a datos de
  // menores. Por eso las tres van en ámbar, abajo.
  'familias.acceso-portal-abrir': 'Acceso al portal concedido a un tutor',
  'familias.acceso-portal-password': 'Contraseña del portal repuesta a un tutor',
  'familias.acceso-portal-revocar': 'Acceso al portal retirado a un tutor',
  'familias.eliminar-tutor': 'Expediente de tutor eliminado',
  'familias.desvincular': 'Tutor desvinculado de un alumno',
  'familias.actualizar': 'Cambio de datos de una familia',
  'familias.actualizarTutor': 'Cambio de datos de un tutor',
  'familias.actualizarRelacion': 'Cambio de la facultad de un tutor sobre un alumno',
  'escuela.actualizar-alumno': 'Cambio de datos de un alumno',
  'escuela.baja-alumno': 'Baja de alumno',

  // Un cargo dado por pagado sin que entrara dinero. Mismo peso que condonar.
  'cobranza.pago-simulado': 'Cargo dado por pagado SIN cobrar',

  // Caja: un cobro de ventanilla y su anulación (con motivo; el recibo queda ANULADO, no se borra).
  'colegiaturas.caja': 'Cobro en caja',
  'colegiaturas.anular': 'Cobro de caja ANULADO',

  'privacidad.publicar-aviso': 'Aviso de privacidad publicado en versión nueva',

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
    e.accion === 'pagos.condonar' ||
    /* Dar por pagado sin cobrar es el mismo acto contable que condonar: una
       deuda de $300 que desaparece sin que entre dinero. */
    e.accion === 'cobranza.pago-simulado' ||
    /* Anular un cobro de caja deshace dinero que ya se recibió: el recibo se conserva ANULADO y los cargos
       vuelven a deberse. Se lee en ámbar, como condonar. */
    e.accion === 'colegiaturas.anular' ||
    /* Publicar un aviso nuevo deja sin efecto todas las autorizaciones
       biométricas del plantel. No es un cambio de texto. */
    e.accion === 'privacidad.publicar-aviso' ||
    /* Crear, reponer o quitar una credencial de portal: es acceso al
       expediente de un menor. `usuarios.*` ya está en ámbar por lo mismo. */
    e.accion.startsWith('familias.acceso-portal');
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
 * «2026-09-04» + fin de día → ISO 8601 con el desfase **del plantel**.
 *
 * Era `-d.getTimezoneOffset()`, o sea el desfase de quien mira. Un director
 * que abre la bitácora desde un portátil en hora de Madrid pedía el día de
 * Madrid: siete horas corridas, media jornada del colegio fuera del filtro sin
 * que nada avisara. `limiteDelDiaEscolar` usa la zona del plantel y resuelve el
 * horario de verano por ICU; el resto del razonamiento sigue igual y está en
 * `lib/reloj.ts`.
 */
export function aIsoConOffset(fecha: string, extremo: 'inicio' | 'fin'): string {
  return limiteDelDiaEscolar(fecha, extremo);
}

/**
 * El reloj de la bitácora es de 24 horas. **Es la única pantalla que lo es.**
 *
 * El panel entero habla en 12 h con a.m./p.m., que es como se habla en México
 * («llegó a las 7:45 de la mañana»). La bitácora no: es un registro de
 * auditoría y ahí la marca de tiempo tiene que ordenar a ojo, no admitir el
 * «12:05 a.m.» que medio mundo lee como mediodía, y llevar segundos, porque
 * dos pasos por la misma puerta caen en el mismo minuto.
 *
 * Las dos salen ya de `lib/reloj.ts`, que además las fija en la zona del
 * plantel: antes formateaban con la del navegador, y una bitácora cuya hora
 * depende de la máquina desde la que se consulta no sirve para auditar nada.
 */
export const cuandoLegible = selloDeTiempo;

export const cuandoCompleto = selloDeTiempoLargo;
