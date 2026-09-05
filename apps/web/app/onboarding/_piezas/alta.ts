import type {
  FamiliaListada,
  NivelAccesoLocal,
  ResumenTenant,
  SaludEscuela,
  SitioConPuertas,
} from '@escuela/dominio';
import type { Conexion } from '../../../lib/api';

/* ══════════════════════════════════════════════════════════════════════════
   EL ALTA DE UN COLEGIO, MEDIDA CONTRA LA REALIDAD

   ── Lo que había ──

   Un asistente de cuatro pasos con «Atrás» y «Siguiente», y el paso activo lo
   decidía en qué botón habías pulsado tú. Podías llegar al cuatro sin haber
   hecho nada, y el indicador de arriba te felicitaba igual. Al revés también:
   un colegio con las puertas ya sincronizadas y el padrón cargado abría la
   pantalla en el paso uno, como si no hubiera empezado.

   Eso no es progreso: es un carrusel. Y esta es la primera pantalla que ve un
   director el día que firma.

   ── Lo que hace esto ──

   Cada paso se MIDE contra el servidor. `configurado`, cuántas puertas hay,
   cuántos permisos de paso, cuántos alumnos, cuántos adultos pueden entrar al
   portal y cuántas autorizaciones del rostro faltan. Nada se guarda en el
   navegador; si mañana alguien borra las puertas, el paso vuelve a estar
   pendiente solo.

   Todo lo de este archivo es puro: recibe respuestas y devuelve pasos.
   ══════════════════════════════════════════════════════════════════════════ */

export type EstadoPaso =
  /** Hecho y comprobado contra el servidor. */
  | 'listo'
  /** Empezado pero incompleto. Cuenta como no hecho, y dice cuánto falta. */
  | 'parcial'
  /** Sin empezar, y se puede empezar ya. */
  | 'pendiente'
  /** Sin empezar y no depende de quien mira: falta algo de antes. */
  | 'bloqueado'
  /** No se pudo consultar. No es lo mismo que estar vacío. */
  | 'desconocido';

/** Qué botón lleva este paso, si lleva alguno. Lo cablea la pantalla. */
export type AccionDelPaso = 'probar' | 'puertas' | 'permisos' | 'recordatorios';

export interface PasoDelAlta {
  id: string;
  titulo: string;
  /** Por qué este paso existe, en una frase que entienda un director. */
  porQue: string;
  estado: EstadoPaso;
  /** Lo que hay HOY, con cifras. Es la prueba de que la medición es real. */
  detalle: string;
  /** Qué hacer a continuación. Solo cuando no está listo. */
  siguiente?: string;
  accion?: AccionDelPaso;
  /**
   * Por qué el botón de este paso NO se puede pulsar ahora mismo. `undefined`
   * significa que sí. Existe porque sincronizar puertas o permisos pega contra
   * la nube de Hikvision: sin conexión responden 503 sin excepción, y ofrecer
   * un botón que se sabe que va a fallar es peor que no ofrecerlo.
   */
  accionImposible?: string;
  /** Enlace a la pantalla donde se resuelve, cuando no se resuelve aquí. */
  enlace?: { href: string; texto: string };
  /**
   * Si cuenta para el porcentaje. El aviso a las familias es repetible y no
   * tiene un «hecho»: contarlo dejaría el alta en 6 de 7 para siempre.
   */
  cuenta: boolean;
}

export interface DatosDelAlta {
  conexion: Conexion | null;
  /** `true` cuando la consulta de conexión falló: no es «no configurado». */
  conexionIlegible: boolean;
  sitios: SitioConPuertas[] | null;
  niveles: NivelAccesoLocal[] | null;
  resumen: ResumenTenant | null;
  salud: SaludEscuela | null;
  familias: FamiliaListada[] | null;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function construirPasos(d: DatosDelAlta): PasoDelAlta[] {
  const conectado = d.conexion?.configurado === true;

  const puertas = d.sitios?.reduce((s, x) => s + x.puertas.length, 0) ?? 0;
  const sitios = d.sitios?.length ?? 0;
  const permisos = d.niveles?.length ?? 0;
  const alumnos = d.resumen?.alumnos ?? 0;
  const adultos = d.resumen?.tutores ?? 0;
  const familias = d.familias?.length ?? 0;

  const conPortal =
    d.familias === null
      ? null
      : d.familias.reduce(
          (s, f) => s + f.tutores.filter((t) => t.usuario !== null && t.usuario.activo).length,
          0,
        );
  const totalAdultos =
    d.familias === null ? adultos : d.familias.reduce((s, f) => s + f.tutores.length, 0);

  const sinRostro = d.salud?.alumnosSinConsentimientoFacial ?? null;

  /* ── 1. La conexión con los torniquetes ──────────────────────────────── */
  const paso1: PasoDelAlta = {
    id: 'conexion',
    titulo: 'Conectar con los torniquetes',
    porQue:
      'Los torniquetes y las cámaras del plantel están en la nube de Hikvision. Sin esa conexión, esta plataforma puede llevar el padrón y la cobranza, pero no abre ninguna puerta.',
    estado: d.conexionIlegible ? 'desconocido' : conectado ? 'listo' : 'pendiente',
    detalle: d.conexionIlegible
      ? 'No se pudo preguntar al servidor si la conexión está en pie.'
      : conectado
        ? `Conectado${d.conexion?.areaDomain ? ` con ${d.conexion.areaDomain}` : ''}.`
        : 'El servidor todavía no tiene sesión con la nube de los torniquetes.',
    siguiente: conectado
      ? undefined
      : 'Esto no se arregla desde aquí ni se hace con una contraseña escrita en esta pantalla: las claves viven solo en el servidor. Pídeselo a quien lo administra.',
    accion: 'probar',
    cuenta: true,
  };

  /* ── 2. El inventario de puertas ─────────────────────────────────────── */
  const paso2: PasoDelAlta = {
    id: 'puertas',
    titulo: 'Traer las puertas del plantel',
    porQue:
      'Se copian de la nube las entradas, las salidas y los torniquetes que el colegio ya tiene instalados, para poder decir por dónde pasa cada alumno.',
    estado:
      d.sitios === null
        ? 'desconocido'
        : puertas > 0
          ? 'listo'
          : conectado
            ? 'pendiente'
            : 'bloqueado',
    detalle:
      d.sitios === null
        ? 'No se pudo consultar el inventario local de puertas.'
        : puertas > 0
          ? `${plural(sitios, 'plantel registrado', 'planteles registrados')} y ${plural(puertas, 'puerta', 'puertas')}.`
          : 'Todavía no hay ninguna puerta registrada.',
    siguiente:
      puertas > 0
        ? undefined
        : conectado
          ? 'Pulsa «Traer las puertas»: se copian solas desde la nube.'
          : 'Hace falta la conexión del paso anterior: las puertas se copian de allí.',
    accion: 'puertas',
    accionImposible: conectado
      ? undefined
      : 'Las puertas se copian de la nube, y ahora mismo no hay conexión con ella.',
    enlace: puertas > 0 ? { href: '/acceso', texto: 'Ver las puertas' } : undefined,
    cuenta: true,
  };

  /* ── 3. Los permisos de paso ─────────────────────────────────────────── */
  const paso3: PasoDelAlta = {
    id: 'permisos',
    titulo: 'Traer los permisos de paso',
    porQue:
      'Un permiso de paso dice qué grupo de personas puede cruzar qué puertas y a qué horas. Sin ellos, tener el rostro de un alumno no le abre nada.',
    estado:
      d.niveles === null
        ? 'desconocido'
        : permisos > 0
          ? 'listo'
          : conectado
            ? 'pendiente'
            : 'bloqueado',
    detalle:
      d.niveles === null
        ? 'No se pudieron consultar los permisos de paso.'
        : permisos > 0
          ? `${plural(permisos, 'permiso de paso copiado', 'permisos de paso copiados')} del plantel.`
          : 'Todavía no hay ningún permiso de paso copiado.',
    siguiente:
      permisos > 0
        ? undefined
        : conectado
          ? 'Pulsa «Traer los permisos»: se copian desde la nube igual que las puertas.'
          : 'Hace falta la conexión del primer paso.',
    accion: 'permisos',
    accionImposible: conectado
      ? undefined
      : 'Los permisos de paso se copian de la nube, y ahora mismo no hay conexión con ella.',
    cuenta: true,
  };

  /* ── 4. El padrón ────────────────────────────────────────────────────── */
  const paso4: PasoDelAlta = {
    id: 'padron',
    titulo: 'Cargar familias y alumnos',
    porQue:
      'Es el censo del colegio: sin él no hay a quién abrirle la puerta, a quién pasarle lista ni a quién cobrarle la colegiatura.',
    estado:
      d.resumen === null
        ? 'desconocido'
        : alumnos > 0 && familias > 0
          ? 'listo'
          : alumnos > 0 || familias > 0
            ? 'parcial'
            : 'pendiente',
    detalle:
      d.resumen === null
        ? 'No se pudo consultar el censo del plantel.'
        : `${plural(alumnos, 'alumno', 'alumnos')} en el padrón y ${plural(familias, 'familia', 'familias')} registradas.`,
    siguiente:
      alumnos > 0 && familias > 0
        ? undefined
        : familias === 0
          ? 'Empieza por las familias: el alumno se da de alta dentro de una.'
          : 'Ya hay familias; ahora da de alta a los hijos de cada una.',
    enlace:
      familias === 0
        ? { href: '/familias', texto: 'Ir a Familias' }
        : { href: '/alumnos', texto: 'Ir a Alumnos' },
    cuenta: true,
  };

  /* ── 5. El acceso de las familias ────────────────────────────────────── */
  const faltanPortal = conPortal === null ? null : totalAdultos - conPortal;
  const paso5: PasoDelAlta = {
    id: 'portal',
    titulo: 'Dar acceso a las familias',
    porQue:
      'El portal es por donde el padre o la madre autoriza el uso del rostro de su hijo, ve sus entradas y salidas y paga. Sin acceso, cada autorización hay que recogerla en ventanilla, en papel.',
    estado:
      conPortal === null
        ? 'desconocido'
        : totalAdultos === 0
          ? 'pendiente'
          : faltanPortal === 0
            ? 'listo'
            : conPortal > 0
              ? 'parcial'
              : 'pendiente',
    detalle:
      conPortal === null
        ? 'No se pudo consultar quién tiene acceso al portal.'
        : totalAdultos === 0
          ? 'Todavía no hay ningún adulto registrado.'
          : `${conPortal} de ${totalAdultos} adultos pueden entrar al portal.`,
    siguiente:
      conPortal !== null && faltanPortal !== null && faltanPortal > 0
        ? `Faltan ${plural(faltanPortal, 'adulto', 'adultos')}. El acceso se crea en el mismo paso que se registra al adulto, desde la ficha de su familia.`
        : undefined,
    enlace: { href: '/familias?falta=sin-portal', texto: 'Ver quién no entra' },
    cuenta: true,
  };

  /* ── 6. Las autorizaciones del rostro ────────────────────────────────── */
  const paso6: PasoDelAlta = {
    id: 'rostro',
    titulo: 'Recabar la autorización del rostro',
    porQue:
      'El rostro de un menor es un dato biométrico: hace falta que su tutor lo autorice por escrito antes de tomarlo. Mientras no la haya, el alumno entra con credencial.',
    estado:
      sinRostro === null || d.resumen === null
        ? 'desconocido'
        : alumnos === 0
          ? 'bloqueado'
          : sinRostro === 0
            ? 'listo'
            : sinRostro < alumnos
              ? 'parcial'
              : 'pendiente',
    detalle:
      sinRostro === null || d.resumen === null
        ? 'No se pudo consultar cuántas autorizaciones faltan.'
        : alumnos === 0
          ? 'Sin alumnos en el padrón todavía no hay nada que autorizar.'
          : sinRostro === 0
            ? `Los ${alumnos} alumnos tienen autorización.`
            : `${alumnos - sinRostro} de ${alumnos} alumnos tienen autorización; faltan ${sinRostro}.`,
    siguiente:
      sinRostro !== null && sinRostro > 0 && alumnos > 0
        ? 'Cada tutor la otorga desde su portal, o se firma en ventanilla. Es lo último que hay que perseguir antes de encender los torniquetes.'
        : undefined,
    enlace:
      alumnos > 0
        ? { href: '/alumnos?falta=sin-autorizacion', texto: 'Ver a quién le falta' }
        : undefined,
    cuenta: true,
  };

  /* ── 7. El aviso a las familias ──────────────────────────────────────── */
  const paso7: PasoDelAlta = {
    id: 'recordatorios',
    titulo: 'Avisar a las familias',
    porQue:
      'Deja un aviso en el portal de cada tutor para que revise su autorización y conozca la plataforma. Es el empujón que convierte el paso anterior en firmas.',
    // Repetible por definición: no tiene «hecho», así que no cuenta para el
    // porcentaje. Lo que sí tiene es un requisito: gente a quien avisar.
    estado: adultos > 0 ? 'pendiente' : 'bloqueado',
    detalle:
      adultos > 0
        ? `Hay ${plural(adultos, 'adulto', 'adultos')} a quien avisar. Se puede repetir las veces que haga falta.`
        : 'Todavía no hay ningún adulto registrado a quien avisar.',
    siguiente:
      adultos > 0 ? 'Mándalo cuando el padrón esté completo, no antes.' : undefined,
    accion: 'recordatorios',
    accionImposible:
      adultos > 0 ? undefined : 'Todavía no hay ningún adulto registrado a quien avisar.',
    cuenta: false,
  };

  return [paso1, paso2, paso3, paso4, paso5, paso6, paso7];
}

export interface ProgresoDelAlta {
  listos: number;
  total: number;
  porcentaje: number;
  /** El primer paso que no está listo. Es «por dónde sigo». */
  siguiente: PasoDelAlta | null;
  /** `true` cuando algo no se pudo consultar: el porcentaje no es de fiar. */
  incompleto: boolean;
}

export function medirProgreso(pasos: readonly PasoDelAlta[]): ProgresoDelAlta {
  const cuentan = pasos.filter((p) => p.cuenta);
  const listos = cuentan.filter((p) => p.estado === 'listo').length;
  return {
    listos,
    total: cuentan.length,
    porcentaje: cuentan.length === 0 ? 0 : Math.round((listos / cuentan.length) * 100),
    siguiente: cuentan.find((p) => p.estado !== 'listo') ?? null,
    incompleto: pasos.some((p) => p.estado === 'desconocido'),
  };
}

/** Cómo se pinta cada estado. Definido una vez, no en el JSX. */
export const PINTA_PASO: Record<
  EstadoPaso,
  { texto: string; color: 'success' | 'warning' | 'info' | 'default' | 'error'; variable: string }
> = {
  listo: { texto: 'Listo', color: 'success', variable: 'var(--ae-exito)' },
  parcial: { texto: 'A medias', color: 'warning', variable: 'var(--ae-aviso)' },
  pendiente: { texto: 'Pendiente', color: 'info', variable: 'var(--ae-info)' },
  bloqueado: { texto: 'Falta lo anterior', color: 'default', variable: 'var(--ae-texto-tenue)' },
  desconocido: { texto: 'No se pudo comprobar', color: 'error', variable: 'var(--ae-peligro)' },
};
