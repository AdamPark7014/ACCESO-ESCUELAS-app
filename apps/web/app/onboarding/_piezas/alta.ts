import type {
  CicloEscolar,
  FamiliaListada,
  GrupoConCiclo,
  MarcaColegio,
  NivelAccesoLocal,
  ResumenTenant,
  SaludEscuela,
  SitioConPuertas,
} from '@escuela/dominio';
import type { Conexion, UsuarioDelPanel } from '../../../lib/api';
import { esCuentaDeFamilia } from '../../usuarios/_piezas/filtro';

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

   ── El orden (05-12-2026) ──

   Eran siete pasos y cuatro eran de torniquetes: un colegio que no los usa
   (o que todavía no los instala) no podía llegar al cien por ciento ni
   empezar a operar. Ahora el alta empieza por lo que TODO colegio necesita
   —su marca, el ciclo, los grupos, el personal y las familias— y la
   conexión con Hik-Connect va al final, como opcional: se mide y se puede
   hacer, pero no cuenta para el porcentaje ni frena el «listo para operar».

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
export type AccionDelPaso = 'probar' | 'puertas' | 'permisos' | 'recordatorios' | 'marca';

/** El alta tiene dos mitades: lo que todo colegio necesita y lo de los torniquetes (opcional). */
export type GrupoDePasos = 'arranque' | 'torniquetes';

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
  grupo: GrupoDePasos;
  /** Se puede dejar sin hacer y el colegio opera igual (los torniquetes). */
  opcional?: boolean;
  /** Algo que todavía no existe y que el paso anuncia, para que nadie lo busque en vano. */
  proximamente?: { boton: string; texto: string };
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
  /** `null`: no se pudo consultar. */
  marca: MarcaColegio | null;
  ciclos: CicloEscolar[] | null;
  grupos: GrupoConCiclo[] | null;
  /** Las cuentas del plantel (solo las ve la administración): `null` si no se pudo o no se puede consultar. */
  usuarios: UsuarioDelPanel[] | null;
  /** Quién mira: su propia cuenta no cuenta como «personal invitado». */
  yoId: string | null;
  /**
   * Lo que mide el asistente de estructura (bloque 2): plan de materias y carga académica. `null`: no se pudo
   * consultar; sin el campo (pantallas viejas, pruebas anteriores) esos dos pasos no se muestran.
   */
  asistente?: MedidaDelAsistente | null;
}

export interface MedidaDelAsistente {
  grupos: number;
  materiasDeGrado: number;
  carga: { celdas: number; cursos: number; conTitular: number };
  /** Paso «Cobro» (bloque 4). Sin el campo (pantallas viejas, pruebas anteriores) el paso no se muestra. */
  cobro?: { planesConPrecio: number; cargos: number };
}

/** El asistente vive en una sola pantalla con un paso por pestaña. */
export const enlaceAsistente = (paso: 'estructura' | 'materias' | 'personal' | 'carga' | 'cobro' | 'alumnos') =>
  `/onboarding/asistente?paso=${paso}`;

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

  /* ── A. Datos y marca del colegio ────────────────────────────────────── */
  const m = d.marca;
  const faltasDeMarca = m
    ? [
        !m.marcaNombreCorto ? 'el nombre corto' : null,
        !m.marcaLogoUrl ? 'el logo' : null,
        !m.marcaColorPrimario ? 'el color' : null,
      ].filter((x): x is string => x !== null)
    : [];
  const marcaCompleta = m !== null && Boolean(m.marcaNombreCorto) && Boolean(m.marcaLogoUrl || m.marcaColorPrimario);
  const marca: PasoDelAlta = {
    id: 'marca',
    titulo: 'Datos y marca del colegio',
    porQue:
      'El nombre, el logo y el color del colegio salen en el panel, en el portal de las familias y en las boletas impresas. Sin ellos todo se ve como de la plataforma, no del colegio.',
    estado: m === null ? 'desconocido' : marcaCompleta ? 'listo' : faltasDeMarca.length < 3 ? 'parcial' : 'pendiente',
    detalle:
      m === null
        ? 'No se pudo consultar la marca del colegio.'
        : marcaCompleta
          ? `Se ve como «${m.marcaNombreCorto}»${m.marcaLogoUrl ? ', con logo' : ''}${m.marcaColorPrimario ? ' y color propio' : ''}.`
          : faltasDeMarca.length === 3
            ? `Todavía se ve con la marca de la plataforma. El colegio se llama «${m.nombre}».`
            : `Falta ${faltasDeMarca.join(' y ')}.`,
    siguiente: marcaCompleta ? undefined : 'Ponle su nombre corto, su color y su logo: son tres campos y se cambian cuando quieras.',
    accion: 'marca',
    cuenta: true,
    grupo: 'arranque',
  };

  /* ── B. El ciclo escolar ─────────────────────────────────────────────── */
  const vigente = d.ciclos?.find((c) => c.vigente) ?? null;
  const ciclo: PasoDelAlta = {
    id: 'ciclo',
    titulo: 'Abrir el ciclo escolar',
    porQue:
      'Todo cuelga del ciclo: los grupos, las calificaciones, las boletas y los cargos de colegiatura. Sin un ciclo vigente no se puede crear ni un grupo.',
    estado: d.ciclos === null ? 'desconocido' : vigente ? 'listo' : d.ciclos.length > 0 ? 'parcial' : 'pendiente',
    detalle:
      d.ciclos === null
        ? 'No se pudieron consultar los ciclos.'
        : vigente
          ? `Ciclo vigente: ${vigente.nombre}.`
          : d.ciclos.length > 0
            ? `Hay ${plural(d.ciclos.length, 'ciclo', 'ciclos')}, pero ninguno está vigente.`
            : 'Todavía no hay ningún ciclo escolar.',
    siguiente: vigente ? undefined : 'Dale nombre y fechas al ciclo en curso (por ejemplo «2026-2027»).',
    enlace: { href: '/estructura', texto: vigente ? 'Ver el ciclo' : 'Crear el ciclo' },
    cuenta: true,
    grupo: 'arranque',
  };

  /* ── C. Los grupos ───────────────────────────────────────────────────── */
  const gruposDelCiclo = vigente ? (d.grupos ?? []).filter((g) => g.cicloId === vigente.id) : [];
  const grupos: PasoDelAlta = {
    id: 'grupos',
    titulo: 'Crear los grupos',
    porQue:
      'Un grupo es «1.° A de primaria»: ahí se inscriben los alumnos, se pasa lista y se asignan las materias. Sin grupos no hay dónde poner a nadie.',
    estado:
      d.grupos === null || d.ciclos === null
        ? 'desconocido'
        : !vigente
          ? 'bloqueado'
          : gruposDelCiclo.length > 0
            ? 'listo'
            : 'pendiente',
    detalle:
      d.grupos === null || d.ciclos === null
        ? 'No se pudieron consultar los grupos.'
        : !vigente
          ? 'Falta el ciclo vigente para poder crear grupos.'
          : gruposDelCiclo.length > 0
            ? `${plural(gruposDelCiclo.length, 'grupo', 'grupos')} en ${vigente.nombre}.`
            : `Todavía no hay grupos en ${vigente.nombre}.`,
    siguiente:
      gruposDelCiclo.length > 0 || !vigente
        ? undefined
        : 'Llena la tabla por nivel (grados, letras y cupo) y se crean todos los grupos de una vez.',
    enlace: vigente
      ? {
          href: enlaceAsistente('estructura'),
          texto: gruposDelCiclo.length > 0 ? 'Revisar la estructura' : 'Crear los grupos en lote',
        }
      : undefined,
    cuenta: true,
    grupo: 'arranque',
  };

  /* ── D. El personal ──────────────────────────────────────────────────── */
  const personal = (d.usuarios ?? []).filter((u) => !esCuentaDeFamilia(u.rol) && u.rol !== 'SUPER_ADMIN' && u.activo && u.id !== d.yoId);
  const sinEstrenar = personal.filter((u) => !u.ultimoAcceso);
  const equipo: PasoDelAlta = {
    id: 'personal',
    titulo: 'Invitar al personal',
    porQue:
      'Docentes, control escolar, caja y caseta entran con su propia cuenta y solo ven lo suyo. Reciben por correo un enlace para elegir su contraseña: nadie teclea la de otro.',
    estado:
      d.usuarios === null
        ? 'desconocido'
        : personal.length === 0
          ? 'pendiente'
          : sinEstrenar.length === 0
            ? 'listo'
            : 'parcial',
    detalle:
      d.usuarios === null
        ? 'No se pudieron consultar las cuentas (solo la administración las ve).'
        : personal.length === 0
          ? 'Todavía no hay más cuentas que la tuya.'
          : sinEstrenar.length === 0
            ? `${plural(personal.length, 'persona del personal', 'personas del personal')}, y todas ya entraron.`
            : `${personal.length - sinEstrenar.length} de ${personal.length} del personal ya entraron; ${plural(sinEstrenar.length, 'no ha entrado', 'no han entrado')}.`,
    siguiente:
      d.usuarios !== null && sinEstrenar.length > 0
        ? 'Reenvía la invitación a quien no ha entrado, desde Usuarios.'
        : personal.length === 0 && d.usuarios !== null
          ? 'Sube la plantilla de Excel con nombre, correo y puesto: a cada quien le llega su invitación.'
          : undefined,
    enlace:
      personal.length === 0
        ? { href: enlaceAsistente('personal'), texto: 'Subir el personal desde Excel' }
        : { href: '/usuarios', texto: 'Ver el personal' },
    cuenta: true,
    grupo: 'arranque',
  };

  /* ── Torniquetes (opcional): 1. La conexión ──────────────────────────── */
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
    cuenta: false,
    opcional: true,
    grupo: 'torniquetes',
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
    cuenta: false,
    opcional: true,
    grupo: 'torniquetes',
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
    cuenta: false,
    opcional: true,
    grupo: 'torniquetes',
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
          ? 'Sube la plantilla con cada alumno y su tutor: los hermanos con el mismo correo quedan en una familia.'
          : 'Ya hay familias; ahora da de alta a los hijos de cada una.',
    // El padrón entero se sube de una vez con la plantilla de Excel (asistente, bloque 2); después, uno por uno.
    enlace:
      alumnos === 0
        ? { href: enlaceAsistente('alumnos'), texto: 'Subir alumnos y familias desde Excel' }
        : { href: '/alumnos', texto: 'Ir a Alumnos' },
    cuenta: true,
    grupo: 'arranque',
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
    grupo: 'arranque',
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
    cuenta: false,
    opcional: true,
    grupo: 'torniquetes',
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
    grupo: 'arranque',
  };

  // Primero lo que todo colegio necesita; los torniquetes de Hik-Connect, al final y opcionales.
  const delAsistente = pasosDelAsistente(d, gruposDelCiclo.length);
  return [
    marca,
    ciclo,
    grupos,
    ...delAsistente.slice(0, 1),
    equipo,
    ...delAsistente.slice(1),
    paso4,
    paso5,
    paso7,
    paso1,
    paso2,
    paso3,
    paso6,
  ];
}

/** Plan de materias y carga académica, medidos contra el servidor como los demás pasos. */
function pasosDelAsistente(d: DatosDelAlta, grupos: number): PasoDelAlta[] {
  if (d.asistente === undefined) return [];
  const a = d.asistente;
  const materias: PasoDelAlta = {
    id: 'materias',
    titulo: 'Materias por grado',
    porQue:
      'El plan dice qué materias lleva cada grado y cuántas horas por semana. Viene precargado con el de la SEP; la escuela apaga las que no da y agrega las suyas.',
    estado: a === null ? 'desconocido' : a.materiasDeGrado > 0 ? 'listo' : grupos === 0 ? 'bloqueado' : 'pendiente',
    detalle:
      a === null
        ? 'No se pudo consultar el plan de materias.'
        : a.materiasDeGrado > 0
          ? `${plural(a.materiasDeGrado, 'materia guardada', 'materias guardadas')} en el plan por grado.`
          : grupos === 0
            ? 'Primero los grupos: el plan es por grado.'
            : 'Todavía no se guarda el plan de materias.',
    siguiente: a && a.materiasDeGrado === 0 && grupos > 0 ? 'Revisa el plan SEP propuesto y guárdalo.' : undefined,
    enlace: { href: enlaceAsistente('materias'), texto: a?.materiasDeGrado ? 'Revisar las materias' : 'Armar el plan' },
    cuenta: true,
    grupo: 'arranque',
  };
  const c = a?.carga;
  const carga: PasoDelAlta = {
    id: 'carga',
    titulo: 'Carga académica',
    porQue:
      'Quién da qué materia a qué grupo. Al guardarla se crea cada clase con su maestro titular, y eso es lo que el maestro ve en su Aula.',
    estado:
      a === null || !c
        ? 'desconocido'
        : a.materiasDeGrado === 0
          ? 'bloqueado'
          : c.celdas > 0 && c.conTitular >= c.celdas
            ? 'listo'
            : c.conTitular > 0
              ? 'parcial'
              : 'pendiente',
    detalle:
      a === null || !c
        ? 'No se pudo consultar la carga académica.'
        : a.materiasDeGrado === 0
          ? 'Hace falta el plan de materias del paso anterior.'
          : `${c.conTitular} de ${plural(c.celdas, 'clase', 'clases')} con maestro titular.`,
    siguiente:
      c && a && a.materiasDeGrado > 0 && c.conTitular < c.celdas
        ? 'Elige al maestro de cada grupo y materia; en primaria, «la titular da todas» llena el renglón.'
        : undefined,
    enlace: { href: enlaceAsistente('carga'), texto: c?.conTitular ? 'Revisar la carga' : 'Asignar maestros' },
    cuenta: true,
    grupo: 'arranque',
  };
  if (!a || a.cobro === undefined) return [materias, carga];
  const planes = a.cobro.planesConPrecio;
  const cobro: PasoDelAlta = {
    id: 'cobro',
    titulo: 'Plan de cobro',
    porQue:
      'La inscripción y las colegiaturas de cada nivel. Con el plan, cada alumno nace con sus cargos al inscribirlo en un grupo y nadie los captura a mano.',
    estado: planes > 0 ? 'listo' : grupos === 0 ? 'bloqueado' : 'pendiente',
    detalle:
      planes > 0
        ? `${plural(planes, 'nivel con precios', 'niveles con precios')}; ${plural(a.cobro.cargos, 'cargo generado', 'cargos generados')}.`
        : grupos === 0
          ? 'Primero los grupos: el plan es por nivel.'
          : 'Todavía no hay montos de inscripción ni de colegiatura.',
    siguiente: planes === 0 && grupos > 0 ? 'Pon la inscripción y la colegiatura de cada nivel.' : undefined,
    enlace: { href: enlaceAsistente('cobro'), texto: planes ? 'Revisar el plan' : 'Poner los precios' },
    cuenta: true,
    grupo: 'arranque',
  };
  return [materias, carga, cobro];
}

export interface ProgresoDelAlta {
  listos: number;
  total: number;
  porcentaje: number;
  /** El primer paso que no está listo. Es «por dónde sigo». */
  siguiente: PasoDelAlta | null;
  /** `true` cuando algo no se pudo consultar: el porcentaje no es de fiar. */
  incompleto: boolean;
  /** Pasos opcionales (torniquetes) que todavía no están listos: no frenan nada, pero se dicen. */
  opcionalesPendientes: number;
}

export function medirProgreso(pasos: readonly PasoDelAlta[]): ProgresoDelAlta {
  const cuentan = pasos.filter((p) => p.cuenta);
  const listos = cuentan.filter((p) => p.estado === 'listo').length;
  return {
    listos,
    total: cuentan.length,
    porcentaje: cuentan.length === 0 ? 0 : Math.round((listos / cuentan.length) * 100),
    siguiente: cuentan.find((p) => p.estado !== 'listo') ?? null,
    // Un paso opcional que no se pudo consultar no vuelve dudoso un porcentaje que no lo cuenta.
    incompleto: cuentan.some((p) => p.estado === 'desconocido'),
    opcionalesPendientes: pasos.filter((p) => p.opcional && p.estado !== 'listo').length,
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
