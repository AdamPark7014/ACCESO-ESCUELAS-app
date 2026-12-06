/**
 * LOS DOMINIOS — qué se compara en cada sección del portal, y cómo.
 *
 * ══ Por qué este archivo existe y no está dentro de la web ══
 *
 * Cada tabla de casos habla el idioma de la FAMILIA («¿la entregó?», «¿cuánto
 * debo por Sofía?»), que no es el de ninguna plataforma. Alguien tiene que
 * traducir lo que responde cada espejo a ese idioma, y esa traducción es una
 * decisión del verificador —qué preguntas comparten los tres espejos— y no de
 * la web.
 *
 * Si viviera dentro de `apps/web` pasarían las dos cosas malas a la vez: sería
 * la web quien decide qué se le compara, y cambiarla no se vería como lo que
 * es. Aquí, tocar una `proyectar` es un cambio visible en un archivo que solo
 * sirve para esto.
 *
 * ══ La forma de un dominio ══
 *
 *   clave            nombre corto, el del archivo de casos
 *   tabla            `casos-<clave>.json`, en esta misma carpeta
 *   modulo           la pieza de la web que se EJECUTA
 *   funciones        una entrada por cada función que los casos pueden pedir.
 *                    `llamar(mod, entrada)` construye los argumentos desde el
 *                    caso neutro; `proyectar(bruto)` lleva la respuesta al
 *                    idioma de la familia.
 *   validar          comprobaciones extra sobre la tabla, si el dominio tiene
 *                    invariantes propias (ver `dia-del-hijo`).
 *   espejos          dónde vive la pieza equivalente en Android y en iOS. Si
 *                    todavía no existe, el informe dice PENDIENTE — que no es
 *                    lo mismo que DIVERGENCIA, y la diferencia es el punto.
 *   senialesNativas  identificadores que un espejo fiel TIENE que nombrar, con
 *                    su motivo. Es una comprobación floja y se dice que lo es:
 *                    los nativos se leen, no se ejecutan. Solo se ponen los que
 *                    se pueden defender uno por uno; inventarlos es volver al
 *                    comparador de texto que este diseño descartó.
 *
 * ══ Una nota sobre `undefined` ══
 *
 * JSON no lo sabe escribir, y en dos sitios importa: `filtrarAvisos` distingue
 * `hijoId: undefined` («todos») de `hijoId: null` («los que no son de ningún
 * hijo»). La convención aquí es la única que JSON permite: la CLAVE AUSENTE es
 * `undefined`, la clave con `null` es `null`. Cada `llamar` que lo necesita lo
 * monta a mano en vez de derramar el objeto del caso.
 */

/* ══════════════════════════════════════════════════════════════════════════
   Utilidades de construcción

   Los casos son neutros a propósito: un hijo es `{ id, nombre, grupoId }` y no
   un `HijoPortalFamilia` con quince campos que ninguna plataforma comparte.
   Estas fábricas rellenan lo que la web necesita para no reventar y que no
   participa en ninguna decisión.
   ══════════════════════════════════════════════════════════════════════════ */

const hijoWeb = (h) => ({
  id: h.id,
  tenantId: 't',
  nivel: h.nivel ?? 'PRIMARIA',
  grupoId: h.grupoId ?? null,
  persona: { id: `per-${h.id}`, nombre: h.nombre, hctPersonId: null },
  grupo: h.grupoId ? { id: h.grupoId, nombre: h.grupoNombre ?? `Grupo ${h.grupoId}` } : null,
  tutores: [],
});

const cursoWeb = (c) => ({
  id: c.id,
  tenantId: 't',
  nombre: c.nombre ?? 'Materia',
  grupoId: c.grupoId,
  // `grupo: null` se distingue de «no viene la relación»: el segundo es
  // `undefined` y la web cae a «tu hijo». La clave ausente en el caso da eso.
  ...('grupoNombre' in c
    ? { grupo: c.grupoNombre === null ? null : { id: c.grupoId, nombre: c.grupoNombre } }
    : { grupo: { id: c.grupoId, nombre: `Grupo ${c.grupoId}` } }),
  tareas: (c.tareas ?? []).map((t) => ({
    id: t.id,
    cursoId: c.id,
    titulo: t.titulo ?? t.id,
    descripcion: '',
    venceEn: t.venceEn,
    rubricaId: null,
    // Es el contador del GRUPO. Va aquí a propósito, con un número gordo: si
    // algún espejo lo usara para decir «la entregó», se vería en el acto.
    _count: { entregas: 17, comentarios: 0 },
  })),
  materiales: [],
  _count: { materiales: 0, tareas: (c.tareas ?? []).length },
});

const cargoWeb = (c) => ({
  id: c.id,
  tenantId: 't',
  alumnoId: c.alumnoId ?? null,
  cicloId: c.ciclo?.id ?? null,
  quienPaga: 'FAMILIA',
  montoCentavos: c.montoCentavos,
  moneda: 'MXN',
  estado: c.estado,
  creadoEn: c.creadoEn ?? '2026-01-01T00:00:00Z',
  pagadoEn: null,
  motivoCondonacion: null,
  condonadoEn: null,
  condonadoPorId: null,
  ciclo: c.ciclo ? { id: c.ciclo.id, nombre: c.ciclo.nombre } : null,
  alumno: null,
  intentos: [],
});

const calificacionWeb = (c, i) => ({
  id: c.id ?? `cal-${i}`,
  tenantId: 't',
  alumnoId: c.alumnoId ?? 'alu-1',
  cursoId: c.cursoId ?? `cur-${i}`,
  periodo: c.periodo,
  valor: c.valor,
  comentario: c.comentario ?? '',
  curso: c.curso === null ? null : { id: c.cursoId ?? `cur-${i}`, nombre: c.curso },
});

const boletaWeb = (b) => ({
  id: b.id,
  tenantId: 't',
  alumnoId: b.alumnoId,
  cicloId: b.cicloId ?? 'cic-1',
  periodo: b.periodo,
  publicada: true,
  publicadaEn: b.publicadaEn ?? null,
  snapshot: b.snapshot ?? [],
  ciclo: { id: b.cicloId ?? 'cic-1', nombre: b.ciclo ?? '' },
  promedio: b.promedio ?? null,
  materias: b.materias ?? (b.snapshot ?? []).length,
  aprobado: null,
  periodoEval: b.periodoEval ? { id: 'pe-1', nombre: b.periodoEval, orden: 1 } : null,
});

const eventoWeb = (e) => ({
  id: e.id,
  tenantId: 't',
  cursoId: e.curso?.id ?? null,
  titulo: e.titulo ?? e.id,
  inicia: e.inicia,
  termina: e.termina ?? e.inicia,
  curso: e.curso ?? null,
});

const avisoWeb = (a) => ({
  id: a.id,
  tenantId: 't',
  tutorId: 'tut-1',
  alumnoId: a.alumnoId ?? null,
  canal: 'PORTAL',
  tipo: a.tipo ?? 'ENTRADA',
  titulo: a.titulo ?? 'Entrada al plantel',
  cuerpo: '',
  leidaEn: a.leido ? '2026-09-30T10:00:00Z' : null,
  enviadaEn: null,
  error: null,
  creadoEn: '2026-09-30T09:00:00Z',
});

/** Solo las claves que el caso trae de verdad. Ver la nota sobre `undefined`. */
function soloLasQueVienen(fuente, claves) {
  const fuera = {};
  for (const k of claves) if (fuente && k in fuente) fuera[k] = fuente[k];
  return fuera;
}

/* ══════════════════════════════════════════════════════════════════════════
   dia-del-hijo — el dominio que ya existía

   La proyección es la de siempre, movida aquí sin tocarle nada. La web modela
   «dentro» y «salió»; el móvil modela «esperando» y «no llegó». El vocabulario
   de la tabla es la intersección, que es lo que se pinta.
   ══════════════════════════════════════════════════════════════════════════ */

const PUNTUALIDAD_WEB = { puntual: 'PUNTUAL', retardo: 'RETARDO', 'sin-juzgar': 'SIN_JUZGAR' };

function proyectarDiaEscolar(bruto) {
  switch (bruto?.tipo) {
    case 'sin-paso':
      if (bruto.finDeSemana)
        return { estado: 'FIN_DE_SEMANA', puntualidad: 'NO_APLICA', muestraHora: false };
      return {
        estado: bruto.horario?.esperado ? 'SIN_ENTRADA' : 'ESPERANDO',
        puntualidad: 'NO_APLICA',
        muestraHora: false,
      };
    case 'salio':
      // Decisión de Adam (06-12-2026): el torniquete solo dice qué pasó por la puerta.
      // Una salida sin entrada (ni a mano) es «solo consta la salida», no «estuvo».
      if (!bruto.entrada && !bruto.entradaAMano)
        return { estado: 'SOLO_SALIDA', puntualidad: 'NO_APLICA', muestraHora: false };
    // falls through
    case 'dentro':
      return {
        estado: 'ENTRO',
        puntualidad: PUNTUALIDAD_WEB[bruto.retardo] ?? 'SIN_JUZGAR',
        muestraHora: typeof bruto.entrada === 'string' && bruto.entrada.length > 0,
      };
    case 'paso-sin-sentido':
      // La tabla no cubre este caso (ver PARIDAD-MOVIL.md, «qué no compara»).
      // Si alguna vez cae aquí, es que alguien metió un caso nuevo sin decidir
      // qué contestan los otros dos espejos. Se dice, no se traduce a ciegas.
      return { estado: 'PASO_SIN_SENTIDO', puntualidad: 'NO_APLICA', muestraHora: true };
    default:
      return { estado: `DESCONOCIDO(${bruto?.tipo})`, puntualidad: 'NO_APLICA', muestraHora: false };
  }
}

const DIA_DEL_HIJO = {
  clave: 'dia-del-hijo',
  titulo: '¿llegó mi hijo hoy?',
  seccion: '1 · Hoy',
  tabla: 'casos-dia-del-hijo.json',
  modulo: ['apps', 'web', 'app', 'familia', '_piezas', 'dia-escolar.ts'],
  funcionPorOmision: 'estadoDelDia',
  funciones: {
    estadoDelDia: {
      llamar(mod, e) {
        // La web recibe la jornada del NIVEL del alumno; de ella solo mira
        // `entradaHasta`. `entradaDesde` va igual porque alimenta el texto de
        // la ventana, que aquí no se compara.
        const jornada =
          e.cierreHhMm === null
            ? null
            : {
                nivel: 'PREESCOLAR',
                entradaDesde: e.cierreHhMm,
                entradaHasta: e.cierreHhMm,
                antiPassbackMin: 0,
                configurada: true,
                actualizadoEn: null,
              };
        const marcajes = e.marcajes.map((m, i) => ({
          id: `m-${i}`,
          alumnoId: m.alumnoId,
          ocurrioEn: m.ocurrioEn,
          sentido: m.sentido,
          clasificacion: m.clasificacion,
          origen: m.origen,
        }));
        return mod.estadoDelDia(marcajes, jornada, new Date(e.ahora), e.zona);
      },
      proyectar: proyectarDiaEscolar,
      /** Una respuesta como la lee una persona: «ENTRO · PUNTUAL · con hora». */
      enCristiano(r) {
        if (!r) return '(nada)';
        const partes = [r.estado];
        if (r.puntualidad && r.puntualidad !== 'NO_APLICA') partes.push(r.puntualidad);
        if (r.estado === 'ENTRO') partes.push(r.muestraHora ? 'con hora' : 'sin hora');
        return partes.join(' · ');
      },
    },
  },
  /**
   * Un estado fuera del vocabulario es un caso que nadie puede satisfacer, y
   * el fallo que provoca apunta al espejo en vez de a la tabla — que es la
   * peor forma de fallar.
   */
  validar(caso, tabla) {
    const malos = [];
    const esp = caso?.esperado;
    if (!tabla.vocabulario.estado.includes(esp?.estado))
      malos.push(`estado «${esp?.estado}» fuera del vocabulario`);
    if (!tabla.vocabulario.puntualidad.includes(esp?.puntualidad))
      malos.push(`puntualidad «${esp?.puntualidad}» fuera del vocabulario`);
    if (typeof esp?.muestraHora !== 'boolean') malos.push('`muestraHora` tiene que ser true o false');
    if (esp?.estado !== 'ENTRO' && esp?.muestraHora === true)
      malos.push('dice que se muestra una hora de llegada sin haber llegada');
    return malos;
  },
  espejos: {
    android: {
      fuente: [
        'apps', 'movil-nativo', 'android', 'app', 'src', 'main', 'java',
        'mx', 'accesoescuelas', 'movil', 'dominio', 'DiaDelHijo.kt',
      ],
    },
    // `null` = todavía no se fija la ruta; se mira todo el código de producción.
    // Es lo que había y se conserva: iOS nació después que este verificador.
    ios: { fuente: null },
  },
  /** Aquí las señales son los estados mismos: la tabla los declara y el espejo los nombra. */
  senialesDelVocabulario: true,
  senialesNativas: [],
  comoEngancharla: {
    android:
      'En `app/src/test/java/mx/accesoescuelas/movil/dominio/`, una prueba que lea ' +
      '`File("../../../../scripts/paridad/casos-dia-del-hijo.json")` —el directorio de ' +
      'trabajo de un test de Gradle es el del módulo— recorra `casos`, llame a ' +
      '`DiaDelHijo.estado(...)` y compare estado/puntualidad/muestraHora. Un `@Test` por ' +
      'caso, con el `id` en el nombre, para que el fallo diga cuál se separó.',
    ios:
      'Un `XCTestCase` que cargue `casos-dia-del-hijo.json` desde el repositorio ' +
      '(o como recurso del bundle de pruebas), recorra `casos` y compare las tres columnas.',
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   tareas — «¿qué hay que entregar?»
   ══════════════════════════════════════════════════════════════════════════ */

const proyectarPorHijo = (grupos) => ({
  porHijo: (grupos ?? []).map((g) => ({
    hijo: g.hijo,
    hijoId: g.hijoId,
    visibles: g.visibles.map((t) => ({ id: t.id, curso: t.curso, entregada: t.entregada })),
    ocultas: g.ocultas,
    total: g.total,
    pendientes: g.pendientes,
  })),
});

function argumentosTareas(e) {
  const cursos = (e.cursos ?? []).map(cursoWeb);
  const hijos = (e.hijos ?? []).map(hijoWeb);
  const opciones = { ahora: new Date(e.ahora) };
  if ('dias' in e) opciones.dias = e.dias;
  if (e.entregas) {
    opciones.entregas = {
      cursosConsultados: new Set(e.entregas.cursosConsultados ?? []),
      entregadas: new Set(e.entregas.entregadas ?? []),
    };
  }
  return { cursos, hijos, opciones };
}

const TAREAS = {
  clave: 'tareas',
  titulo: 'las próximas entregas',
  seccion: '4 · Próximas entregas',
  tabla: 'casos-tareas.json',
  modulo: ['apps', 'web', 'app', 'familia', '_piezas', 'tareas.ts'],
  funcionPorOmision: 'tareasPorHijo',
  funciones: {
    tareasPorHijo: {
      llamar(mod, e) {
        const { cursos, hijos, opciones } = argumentosTareas(e);
        if ('limite' in e) opciones.limite = e.limite;
        return mod.tareasPorHijo(cursos, hijos, opciones);
      },
      proyectar: proyectarPorHijo,
    },
    tareasProximas: {
      llamar(mod, e) {
        const { cursos, hijos, opciones } = argumentosTareas(e);
        return mod.tareasProximas(cursos, hijos, opciones);
      },
      proyectar: (lista) => ({
        lista: (lista ?? []).map((t) => ({
          id: t.id,
          curso: t.curso,
          hijo: t.hijo,
          hijoId: t.hijoId,
          entregada: t.entregada,
        })),
      }),
    },
    cursosPorConsultar: {
      llamar(mod, e) {
        const { cursos, hijos, opciones } = argumentosTareas(e);
        const tareas = mod.tareasProximas(cursos, hijos, opciones);
        const sub = { ahora: new Date(e.ahora) };
        if ('diasDeConsulta' in e) sub.dias = e.diasDeConsulta;
        return mod.cursosPorConsultar(tareas, sub);
      },
      proyectar: (ids) => ({ cursos: ids ?? [] }),
    },
  },
  espejos: {
    android: { patronFuente: /tarea/i },
    ios: { patronFuente: /tarea/i },
  },
  senialesNativas: [
    {
      token: 'ocultas',
      porQue:
        'Lo que no cabe se CUENTA. Un espejo que recorta y no dice cuántas dejó fuera ' +
        'reproduce el defecto entero: el papá no ve una lista incompleta, ve una lista.',
    },
    {
      token: 'pendientes',
      porQue:
        'Es el conteo que NO cuenta los «no lo sé». Si el espejo no lo nombra, lo más ' +
        'probable es que esté contando `!entregada`, que mete los null en el mismo saco.',
    },
    {
      token: 'entregada',
      porQue:
        'El campo de tres valores. Si el espejo no lo tiene, no puede distinguir «no la ' +
        'entregó» de «no se abrió ese curso», que es la diferencia entre una regañina y nada.',
    },
  ],
  comoEngancharla: {
    android:
      'Una prueba en `app/src/test/.../dominio/` que lea `casos-tareas.json` con la misma ' +
      'ruta relativa que `ParidadDiaDelHijoTest.kt` ya usa, recorra `casos`, despache por ' +
      '`funcion` y compare el resultado proyectado. Un `@Test` por caso, con el `id` en el nombre.',
    ios: 'Un `XCTestCase` que cargue `casos-tareas.json` y recorra `casos` despachando por `funcion`.',
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   cargos — «¿cuánto debo, y por quién?»
   ══════════════════════════════════════════════════════════════════════════ */

const CARGOS = {
  clave: 'cargos',
  titulo: 'lo que se debe, por hijo',
  seccion: '3 · Pagos',
  tabla: 'casos-cargos.json',
  modulo: ['apps', 'web', 'app', 'familia', '_piezas', 'cargos.ts'],
  funcionPorOmision: 'deudaPorHijo',
  funciones: {
    deudaPorHijo: {
      llamar(mod, e) {
        const opciones = soloLasQueVienen(e, ['limite']);
        return mod.deudaPorHijo((e.cargos ?? []).map(cargoWeb), (e.hijos ?? []).map(hijoWeb), opciones);
      },
      proyectar: (d) => ({
        totalCentavos: d?.totalCentavos,
        cuantos: d?.cuantos,
        porHijo: (d?.porHijo ?? []).map((h) => ({
          hijo: h.hijo,
          hijoId: h.hijoId,
          totalCentavos: h.totalCentavos,
          cuantos: h.cuantos,
          ocultos: h.ocultos,
          hayVencido: h.hayVencido,
          visibles: h.visibles.map((c) => ({
            id: c.id,
            montoCentavos: c.montoCentavos,
            vencido: c.vencido,
            ciclo: c.ciclo,
          })),
        })),
      }),
    },
    cicloDelHijo: {
      llamar: (mod, e) => mod.cicloDelHijo((e.cargos ?? []).map(cargoWeb), e.alumnoId),
      proyectar: (id) => ({ cicloId: id ?? null }),
    },
  },
  espejos: {
    android: { patronFuente: /cargo|deuda|pago/i },
    ios: { patronFuente: /cargo|deuda|pago/i },
  },
  senialesNativas: [
    {
      token: 'totalCentavos',
      porQue:
        'El dinero se suma en CENTAVOS ENTEROS. Un espejo cuyo campo se llame `total` a ' +
        'secas, o peor, `totalPesos`, está a un paso de sumar en coma flotante: ahí es ' +
        'donde aparecen los descuadres de un peso que el colegio tiene que explicar.',
    },
    {
      token: 'ocultos',
      porQue:
        'Mismo motivo que en tareas: el recorte del desglose es POR HIJO y lo que no cabe ' +
        'se cuenta. Un «y 8 cargos más» sin decir de quién son es el defecto que esta ' +
        'pieza vino a cerrar.',
    },
    {
      token: 'hayVencido',
      porQue:
        'Es lo que decide el color del renglón. Sin él, o se pinta todo igual —y el papá ' +
        'no ve cuál se le pasó— o se deduce del estado de un solo cargo.',
    },
  ],
  comoEngancharla: {
    android: 'Una prueba que lea `casos-cargos.json` igual que la de `dia-del-hijo`, despachando por `funcion`.',
    ios: 'Un `XCTestCase` que cargue `casos-cargos.json` y recorra `casos`.',
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   academico — calificaciones, boletas y el cierre del ciclo

   ── Sobre el «motivo» del cierre ──
   *
   * `cierreDelCiclo` devuelve una FRASE para el papá, y comparar frases entre
   * tres plataformas es exactamente la fragilidad que este diseño rechazó (iOS
   * las localiza, y la de la web se puede reescribir sin cambiar la decisión).
   * Así que la tabla no fija la frase: fija el MOTIVO, que es la decisión, y
   * comprueba aparte lo único que la frase no puede hacer, que es delatar un
   * ajuste interno del colegio.
   *
   * Si la web reescribe la frase a algo que esta proyección no reconoce, el
   * informe dirá `DESCONOCIDO(...)`. Eso no es un falso positivo: significa que
   * hay un motivo nuevo y que los otros dos espejos no se han enterado.
   ══════════════════════════════════════════════════════════════════════════ */

const MOTIVOS_DEL_CIERRE = [
  [/no le han puesto calificaciones/i, 'SIN_CALIFICACIONES'],
  [/cuánto vale cada periodo|configurar/i, 'PESOS_SIN_CUADRAR'],
  [/cuando terminen todos los periodos/i, 'CICLO_EN_CURSO'],
];

function motivoDelCierre(frase) {
  if (frase === null || frase === undefined) return null;
  for (const [patron, codigo] of MOTIVOS_DEL_CIERRE) if (patron.test(frase)) return codigo;
  return `DESCONOCIDO(${frase})`;
}

/**
 * ¿La frase se guarda para sí el ajuste interno del colegio?
 *
 * El servidor dice «Los pesos del ciclo suman 0.8». Es cierto, y no es para el
 * papá: menciona una decisión de configuración que él no puede tocar ni
 * entender, y lo deja pensando que su hijo hizo algo mal. Cualquier número o
 * la palabra «suman» en la frase es esa fuga.
 */
const sinDetalleInterno = (frase) =>
  frase === null || frase === undefined ? null : !/(\bsuman?\b|\d)/i.test(frase);

const materiaProyectada = (m) => ({
  materia: m.materia,
  valor: m.valor,
  aprobada: m.aprobada,
  comentario: m.comentario,
});

const ACADEMICO = {
  clave: 'academico',
  titulo: 'las calificaciones del hijo',
  seccion: '4b · Calificaciones',
  tabla: 'casos-academico.json',
  modulo: ['apps', 'web', 'app', 'familia', '_piezas', 'academico.ts'],
  funcionPorOmision: 'materiasDelTramo',
  funciones: {
    materiasDelTramo: {
      llamar: (mod, e) => mod.materiasDelTramo((e.calificaciones ?? []).map(calificacionWeb), e.clave),
      proyectar: (ms) => ({ materias: (ms ?? []).map(materiaProyectada) }),
    },
    promedioDelTramo: {
      llamar: (mod, e) => mod.promedioDelTramo((e.calificaciones ?? []).map(calificacionWeb), e.clave),
      proyectar: (p) => ({ promedio: p }),
    },
    periodosCapturados: {
      llamar: (mod, e) => mod.periodosCapturados((e.calificaciones ?? []).map(calificacionWeb)),
      proyectar: (ps) => ({ periodos: ps ?? [] }),
    },
    boletasDelHijo: {
      llamar: (mod, e) => mod.boletasDelHijo((e.boletas ?? []).map(boletaWeb), e.alumnoId),
      proyectar: (bs) => ({
        boletas: (bs ?? []).map((b) => ({
          id: b.id,
          periodo: b.periodo,
          promedio: b.promedio,
          materias: b.materias,
          desglose: b.desglose.map(materiaProyectada),
        })),
      }),
    },
    cierreDelCiclo: {
      llamar: (mod, e) => mod.cierreDelCiclo(e.promedios ?? null),
      proyectar: (c) =>
        c === null || c === undefined
          ? { hayCierre: false, final: null, motivo: null, sinDetalleInterno: null }
          : {
              hayCierre: true,
              final: c.final,
              motivo: motivoDelCierre(c.porQueNoHayFinal),
              sinDetalleInterno: sinDetalleInterno(c.porQueNoHayFinal),
            },
    },
  },
  espejos: {
    android: { patronFuente: /calificacion|academic|boleta/i },
    ios: { patronFuente: /calificacion|academic|boleta/i },
  },
  senialesNativas: [
    {
      token: 'SIN_CALIFICACIONES',
      porQue:
        '«No hay final» tiene tres motivos distintos y el papá necesita el suyo. Un espejo ' +
        'que no los nombre acabará con un booleano y una sola frase para los tres.',
    },
    {
      token: 'PESOS_SIN_CUADRAR',
      porQue:
        'El motivo que NO se le cuenta al papá tal cual viene del servidor. Si el espejo no ' +
        'lo distingue, va a imprimir «los pesos suman 0.8» en la pantalla de una madre.',
    },
  ],
  comoEngancharla: {
    android: 'Una prueba que lea `casos-academico.json` despachando por `funcion`.',
    ios: 'Un `XCTestCase` que cargue `casos-academico.json` y recorra `casos`.',
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   calendario — «¿mañana hay clases?»
   ══════════════════════════════════════════════════════════════════════════ */

const PALABRAS = { hoy: 'HOY', mañana: 'MANIANA' };

const CALENDARIO = {
  clave: 'calendario',
  titulo: 'lo que viene en el calendario',
  seccion: '4c · Lo que viene',
  tabla: 'casos-calendario.json',
  modulo: ['apps', 'web', 'app', 'familia', '_piezas', 'calendario.ts'],
  funcionPorOmision: 'eventosProximos',
  funciones: {
    eventosProximos: {
      llamar(mod, e) {
        const opciones = { ahora: new Date(e.ahora), ...soloLasQueVienen(e, ['dias', 'limite']) };
        return mod.eventosProximos((e.eventos ?? []).map(eventoWeb), opciones);
      },
      proyectar: (evs) => ({
        eventos: (evs ?? []).map((x) => ({ id: x.id, titulo: x.titulo, curso: x.curso })),
      }),
    },
    diasSinClasesProximos: {
      llamar(mod, e) {
        const opciones = { hoy: e.hoy, ...soloLasQueVienen(e, ['limite']) };
        return mod.diasSinClasesProximos(e.diasSinClases ?? [], e.niveles ?? [], opciones);
      },
      proyectar: (ds) => ({
        dias: (ds ?? []).map((d) => ({ id: d.id, fecha: d.fecha, nivel: d.nivel, enDias: d.enDias })),
      }),
    },
    cuandoEnPalabras: {
      llamar: (mod, e) => mod.cuandoEnPalabras(e.enDias),
      proyectar: (p) => ({ palabra: p === null ? null : (PALABRAS[p] ?? `DESCONOCIDO(${p})`) }),
    },
  },
  espejos: {
    android: { patronFuente: /calendario|evento/i },
    ios: { patronFuente: /calendario|evento/i },
  },
  senialesNativas: [
    {
      token: 'nivel',
      porQue:
        'Un día sin clases con nivel es SOLO de ese nivel. Un espejo que no lo mire le dice ' +
        'a la madre de un niño de preescolar que mañana no hay clases porque secundaria ' +
        'tiene consejo técnico, y el niño se queda en casa un día lectivo.',
    },
    {
      token: 'enDias',
      porQue:
        'Es la distancia en días de CALENDARIO, no la resta de dos instantes. Sin un campo ' +
        'propio se acaba restando milisegundos, y ahí el cambio de horario mueve el «mañana».',
    },
  ],
  comoEngancharla: {
    android: 'Una prueba que lea `casos-calendario.json` despachando por `funcion`.',
    ios: 'Un `XCTestCase` que cargue `casos-calendario.json` y recorra `casos`.',
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   avisos — la bandeja, sabiendo de qué hijo es cada uno
   ══════════════════════════════════════════════════════════════════════════ */

function etiquetados(mod, e) {
  return mod.etiquetarAvisos((e.avisos ?? []).map(avisoWeb), (e.hijos ?? []).map(hijoWeb));
}

const AVISOS = {
  clave: 'avisos',
  titulo: 'la bandeja de avisos',
  seccion: '2 · Avisos',
  tabla: 'casos-avisos.json',
  modulo: ['apps', 'web', 'app', 'familia', '_piezas', 'avisos.ts'],
  funcionPorOmision: 'etiquetarAvisos',
  funciones: {
    etiquetarAvisos: {
      llamar: etiquetados,
      proyectar: (es) => ({
        etiquetados: (es ?? []).map((x) => ({ id: x.aviso.id, hijoId: x.hijoId, hijo: x.hijo })),
      }),
    },
    conteoPorHijo: {
      llamar: (mod, e) => mod.conteoPorHijo(etiquetados(mod, e), (e.hijos ?? []).map(hijoWeb)),
      proyectar: (cs) => ({
        conteo: (cs ?? []).map((c) => ({
          hijoId: c.hijoId,
          hijo: c.hijo,
          sinLeer: c.sinLeer,
          total: c.total,
        })),
      }),
    },
    filtrarAvisos: {
      llamar(mod, e) {
        // Aquí es donde la clave ausente importa: `{}` filtra por «todos» y
        // `{hijoId: null}` filtra por «los de la familia». Son cosas distintas.
        const filtro = soloLasQueVienen(e.filtro, ['hijoId', 'soloSinLeer']);
        return mod.filtrarAvisos(etiquetados(mod, e), filtro);
      },
      proyectar: (es) => ({ ids: (es ?? []).map((x) => x.aviso.id) }),
    },
  },
  espejos: {
    android: { patronFuente: /aviso|notificacion/i },
    ios: { patronFuente: /aviso|notificacion/i },
  },
  senialesNativas: [
    {
      token: 'hijoId',
      porQue:
        'Es todo el arreglo: el aviso sabe de qué hijo es. Sin ese campo la bandeja vuelve ' +
        'a ser «14 avisos sin leer» y tres «Entrada al plantel» que no distinguen nada.',
    },
    {
      token: 'sinLeer',
      porQue:
        'El conteo por hijo, que es lo que hace útiles los filtros. Con un solo contador ' +
        'global, una madre con tres hijos no sabe a cuál mirar.',
    },
  ],
  comoEngancharla: {
    android: 'Una prueba que lea `casos-avisos.json` despachando por `funcion`.',
    ios: 'Un `XCTestCase` que cargue `casos-avisos.json` y recorra `casos`.',
  },
};

/* ══════════════════════════════════════════════════════════════════════════
   El orden es el del portal: el de las preguntas de un papá de pie, con una
   mano, a las siete y media de la mañana. Está razonado en la cabecera de
   `apps/web/app/familia/page.tsx` y en `docs/PARIDAD-PORTAL-MOVIL.md`.
   ══════════════════════════════════════════════════════════════════════════ */

export const DOMINIOS = [DIA_DEL_HIJO, AVISOS, CARGOS, TAREAS, ACADEMICO, CALENDARIO];
