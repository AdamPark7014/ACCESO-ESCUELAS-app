/**
 * PARIDAD MÓVIL — el mismo dominio, escrito tres veces, y algo que lo note.
 *
 * ══ Por qué existe esto ══
 *
 * «¿Llegó mi hijo hoy?» está decidido en tres sitios: TypeScript en la web,
 * Kotlin en Android y —cuando exista— Swift en iOS. Nada obliga a los tres a
 * contestar lo mismo, y el compilador de cada uno está encantado de la vida
 * mientras se separan. En `NEXARA-app` esa misma situación acabó en ~1.170
 * líneas copiadas a mano entre Kotlin y Swift, dos incidentes en producción, y
 * un verificador que comparaba Android contra la web mirando el TEXTO de los
 * archivos y sin mirar iOS.
 *
 * ══ El camino elegido: una tabla neutra de casos, no un comparador de texto ══
 *
 * `scripts/paridad/casos-dia-del-hijo.json` fija los casos en un vocabulario
 * que no es el de ninguna plataforma —ENTRO / SOLO_SALIDA / ESPERANDO / SIN_ENTRADA /
 * FIN_DE_SEMANA, y la puntualidad de tres estados— y cada espejo se compara
 * contra ella por lo que RESPONDE, no por lo que declara.
 *
 * La alternativa era parsear los tres archivos y comparar los estados y reglas
 * que declaran, que es lo que hace el `check-app-web-parity.py` de NEXARA. Se
 * descartó por tres pegas que ya se ven en este repo:
 *
 *   1. Aquí los tres espejos NO tienen la misma forma. La web modela «dentro»,
 *      «salió» y «paso sin sentido»; el móvil modela «esperando» y «no llegó».
 *      Un comparador de texto vería divergencias por todas partes y ninguna
 *      sería la que importa.
 *   2. Un comparador de texto solo compara lo que se le ocurrió a quien lo
 *      escribió, y se cae con un `ktlint` o un reformateo.
 *   3. Sobre todo: el defecto que costó 1.868 entradas mal contadas no era una
 *      lista mal escrita. Era un `retardo ? ámbar : verde` sobre un valor de
 *      tres estados. Ningún parser de declaraciones lo habría visto; una tabla
 *      de casos lo caza en el primer caso.
 *
 * La pega de este camino, que es real y hay que decirla: montar la tabla es
 * más trabajo, y **solo mide de verdad los espejos que puede ejecutar**. Lo
 * que este archivo ejecuta hoy es el de TypeScript. Los nativos se comprueban
 * de dos maneras más flojas y explícitas —vocabulario declarado, y si su
 * prueba está enganchada a esta misma tabla—, y el informe lo dice en cada
 * ejecución en vez de aparentar que los mide.
 *
 * ══ Cómo se corre ══
 *
 *   npm run paridad:movil              informe completo
 *   npm run paridad:movil -- --estricto  además rompe con la deuda y lo pendiente
 *
 * Salidas: 0 todo en orden · 1 hay divergencia · 2 el verificador no pudo correr.
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = dirname(AQUI);

const RUTA_TABLA = join(AQUI, 'paridad', 'casos-dia-del-hijo.json');
const RUTA_DEUDA = join(AQUI, 'paridad', 'deuda-registrada.json');
const NOMBRE_TABLA = 'casos-dia-del-hijo.json';

const ESTRICTO = process.argv.includes('--estricto');

/* ══════════════════════════════════════════════════════════════════════════
   Escribir en cristiano

   El mensaje es el producto. Un verificador que dice «los archivos difieren»
   se acaba desactivando; uno que dice qué contesta cada espejo y dónde mirar
   se arregla. De ahí que cada divergencia imprima las dos respuestas, el campo
   exacto en que se separan, y por qué ese caso está en la tabla.
   ══════════════════════════════════════════════════════════════════════════ */

const OK = '✔';
const AVISO = '⚠';
const MAL = '✘';

const lineas = [];
const di = (t = '') => lineas.push(t);

function volcar() {
  process.stdout.write(lineas.join('\n') + '\n');
}

/** «ENTRO · SIN_JUZGAR · con hora» — una respuesta como la lee una persona. */
function enCristiano(r) {
  if (!r) return '(nada)';
  const partes = [r.estado];
  if (r.puntualidad && r.puntualidad !== 'NO_APLICA') partes.push(r.puntualidad);
  if (r.estado === 'ENTRO') partes.push(r.muestraHora ? 'con hora' : 'sin hora');
  return partes.join(' · ');
}

/** Qué campos exactos se separan. Sin esto el mensaje no dice qué arreglar. */
function camposQueDifieren(a, b) {
  return ['estado', 'puntualidad', 'muestraHora'].filter((c) => a?.[c] !== b?.[c]);
}

const mismaRespuesta = (a, b) => camposQueDifieren(a, b).length === 0;

/** Envuelve un párrafo largo con sangría, para que el informe se lea. */
function parrafo(texto, sangria) {
  const ancho = 96 - sangria.length;
  const salida = [];
  let linea = '';
  for (const palabra of String(texto).split(/\s+/)) {
    if (linea && linea.length + 1 + palabra.length > ancho) {
      salida.push(sangria + linea);
      linea = palabra;
    } else {
      linea = linea ? `${linea} ${palabra}` : palabra;
    }
  }
  if (linea) salida.push(sangria + linea);
  return salida.join('\n');
}

const rel = (p) => relative(RAIZ, p).split(sep).join('/');

/* ══════════════════════════════════════════════════════════════════════════
   La tabla y la deuda
   ══════════════════════════════════════════════════════════════════════════ */

function leerJson(ruta, queEs) {
  if (!existsSync(ruta)) {
    di(`${MAL} No existe ${queEs}: ${rel(ruta)}`);
    di('  Sin eso este verificador no compara nada. Restáuralo antes de seguir.');
    volcar();
    process.exit(2);
  }
  try {
    return JSON.parse(readFileSync(ruta, 'utf8'));
  } catch (e) {
    di(`${MAL} ${queEs} no es JSON válido (${rel(ruta)}): ${e.message}`);
    volcar();
    process.exit(2);
  }
}

const tabla = leerJson(RUTA_TABLA, 'la tabla de casos');
const deudaArchivo = leerJson(RUTA_DEUDA, 'la deuda registrada');

/**
 * La tabla se valida antes de usarla. Un caso con un estado que no está en el
 * vocabulario es un caso que nadie puede satisfacer, y el fallo que provoca
 * apunta al espejo en vez de a la tabla — que es la peor forma de fallar.
 */
function validarTabla() {
  const problemas = [];
  const vistos = new Set();
  for (const [i, c] of (tabla.casos ?? []).entries()) {
    const donde = `casos[${i}]${c?.id ? ` («${c.id}»)` : ''}`;
    if (!c?.id) problemas.push(`${donde}: sin \`id\``);
    else if (vistos.has(c.id)) problemas.push(`${donde}: \`id\` repetido`);
    else vistos.add(c.id);
    if (!c?.porQueImporta) problemas.push(`${donde}: sin \`porQueImporta\` — un caso sin motivo escrito no se sabe si se puede tocar`);
    if (!tabla.vocabulario.estado.includes(c?.esperado?.estado))
      problemas.push(`${donde}: estado «${c?.esperado?.estado}» fuera del vocabulario`);
    if (!tabla.vocabulario.puntualidad.includes(c?.esperado?.puntualidad))
      problemas.push(`${donde}: puntualidad «${c?.esperado?.puntualidad}» fuera del vocabulario`);
    if (typeof c?.esperado?.muestraHora !== 'boolean')
      problemas.push(`${donde}: \`muestraHora\` tiene que ser true o false`);
    if (c?.esperado?.estado !== 'ENTRO' && c?.esperado?.muestraHora === true)
      problemas.push(`${donde}: dice que se muestra una hora de llegada sin haber llegada`);
  }
  const idsTabla = new Set((tabla.casos ?? []).map((c) => c.id));
  for (const [i, d] of (deudaArchivo.deudas ?? []).entries()) {
    if (!idsTabla.has(d?.caso))
      problemas.push(`deudas[${i}]: apunta al caso «${d?.caso}», que no está en la tabla`);
    if (!d?.porQue)
      problemas.push(`deudas[${i}] («${d?.caso}»): sin \`porQue\` — una deuda sin motivo escrito es un fallo escondido`);
  }
  if (problemas.length) {
    di(`${MAL} La tabla o la deuda están mal escritas. Esto no es una divergencia: es este verificador, roto.`);
    for (const p of problemas) di(`    · ${p}`);
    volcar();
    process.exit(2);
  }
}
validarTabla();

const CASOS = tabla.casos;
const deudaDe = (espejo, caso) =>
  (deudaArchivo.deudas ?? []).find((d) => d.espejo === espejo && d.caso === caso);

/* ══════════════════════════════════════════════════════════════════════════
   ESPEJO 1 — la web, ejecutada de verdad

   Se importa `estadoDelDia` y se le pasan los casos. Su respuesta es más rica
   que la de la tabla —distingue «dentro» de «salió»— así que se proyecta al
   vocabulario de la familia, que es la intersección de los tres espejos. La
   proyección está aquí a propósito y no dentro de la web: es una decisión de
   ESTE verificador sobre qué preguntas comparten los tres, y cambiarla tiene
   que ser un cambio visible en este archivo.
   ══════════════════════════════════════════════════════════════════════════ */

const RUTA_WEB = join(RAIZ, 'apps', 'web', 'app', 'familia', '_piezas', 'dia-escolar.ts');

const PUNTUALIDAD_WEB = { puntual: 'PUNTUAL', retardo: 'RETARDO', 'sin-juzgar': 'SIN_JUZGAR' };

function proyectarWeb(bruto) {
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

async function correrEspejoWeb() {
  if (!existsSync(RUTA_WEB)) {
    return { presente: false, resultados: null };
  }
  let estadoDelDia;
  try {
    ({ estadoDelDia } = await import(pathToFileURL(RUTA_WEB).href));
  } catch (e) {
    di(`${MAL} No se pudo cargar el espejo web (${rel(RUTA_WEB)}).`);
    di(parrafo(
      'Este verificador lo EJECUTA, así que necesita `tsx` y las dependencias del ' +
        'espacio de trabajo instaladas. Esto no es una divergencia: es que no se pudo medir. ' +
        `Detalle: ${e.message}`,
      '    ',
    ));
    volcar();
    process.exit(2);
  }

  const resultados = new Map();
  for (const caso of CASOS) {
    const { marcajes, cierreHhMm, ahora, zona } = caso.entrada;
    // La web recibe la jornada del NIVEL del alumno; de ella solo mira
    // `entradaHasta`. `entradaDesde` va igual porque alimenta el texto de la
    // ventana, que aquí no se compara.
    const jornada =
      cierreHhMm === null
        ? null
        : {
            nivel: 'PREESCOLAR',
            entradaDesde: cierreHhMm,
            entradaHasta: cierreHhMm,
            antiPassbackMin: 0,
            configurada: true,
            actualizadoEn: null,
          };
    const paraWeb = marcajes.map((m, i) => ({
      id: `m-${i}`,
      alumnoId: m.alumnoId,
      ocurrioEn: m.ocurrioEn,
      sentido: m.sentido,
      clasificacion: m.clasificacion,
      origen: m.origen,
    }));
    let bruto;
    try {
      bruto = estadoDelDia(paraWeb, jornada, new Date(ahora), zona);
    } catch (e) {
      bruto = { tipo: `EXCEPCION: ${e.message}` };
    }
    resultados.set(caso.id, { proyectado: proyectarWeb(bruto), bruto });
  }
  return { presente: true, resultados };
}

/* ══════════════════════════════════════════════════════════════════════════
   ESPEJOS 2 y 3 — los nativos, leídos y NO ejecutados

   Aquí no se arranca una JVM ni un simulador: eso ataría el `npm test` de la
   raíz a tener JDK y Xcode instalados, y un verificador que no se puede correr
   es un verificador apagado.

   Lo que sí se comprueba, y es todo lo que se comprueba:
     · que el espejo exista;
     · que declare el vocabulario entero — es el defecto de los 1.868: colapsar
       tres estados en un booleano empieza por no nombrar el tercero;
     · que alguna de SUS pruebas lea ESTA tabla, que es lo único que convierte
       la comparación en comportamiento de verdad.
   ══════════════════════════════════════════════════════════════════════════ */

/** Identificadores del código fuente, normalizados: `SIN_JUZGAR`, `sinJuzgar` y `SinJuzgar` son el mismo. */
function identificadoresNormalizados(texto) {
  const fuera = new Set();
  for (const bruto of texto.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) {
    fuera.add(bruto.replace(/_/g, '').toUpperCase());
  }
  return fuera;
}

const TOKENS_VOCABULARIO = [
  ...tabla.vocabulario.estado,
  ...tabla.vocabulario.puntualidad.filter((p) => p !== 'NO_APLICA'),
];

function archivosBajo(raiz, extension) {
  const fuera = [];
  const pila = [raiz];
  while (pila.length) {
    const dir = pila.pop();
    let entradas;
    try {
      entradas = readdirSync(dir);
    } catch {
      continue;
    }
    for (const nombre of entradas) {
      // `build/` y `.gradle/` traen fuentes generadas: leerlas daría por bueno
      // un vocabulario que nadie escribió.
      if (nombre === 'build' || nombre === '.gradle' || nombre === 'Pods' || nombre === '.build') continue;
      const p = join(dir, nombre);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) pila.push(p);
      else if (nombre.endsWith(extension)) fuera.push(p);
    }
  }
  return fuera;
}

const ESPEJOS_NATIVOS = [
  {
    clave: 'android',
    titulo: 'espejo Android (Kotlin)',
    raiz: join(RAIZ, 'apps', 'movil-nativo', 'android'),
    fuente: join(
      RAIZ, 'apps', 'movil-nativo', 'android', 'app', 'src', 'main', 'java',
      'mx', 'accesoescuelas', 'movil', 'dominio', 'DiaDelHijo.kt',
    ),
    extension: '.kt',
    esPrueba: (p) => p.includes(`${sep}src${sep}test${sep}`) || p.includes(`${sep}src${sep}androidTest${sep}`),
    /* Desde el directorio del módulo Gradle (`apps/movil-nativo/android/app`)
       la tabla está cuatro niveles arriba. Se escribe aquí para que el aviso
       diga qué hacer y no solo que falta algo. */
    comoEngancharla:
      'En `app/src/test/java/mx/accesoescuelas/movil/dominio/`, una prueba que lea ' +
      '`File("../../../../scripts/paridad/casos-dia-del-hijo.json")` —el directorio de ' +
      'trabajo de un test de Gradle es el del módulo— recorra `casos`, llame a ' +
      '`DiaDelHijo.estado(...)` y compare estado/puntualidad/muestraHora. Un `@Test` por ' +
      'caso, con el `id` en el nombre, para que el fallo diga cuál se separó.',
    quienLoEscribe: 'el agente de Android',
  },
  {
    clave: 'ios',
    titulo: 'espejo iOS (Swift)',
    raiz: join(RAIZ, 'apps', 'movil-nativo', 'ios'),
    fuente: null, // se busca: el otro agente aún no ha fijado la ruta
    extension: '.swift',
    esPrueba: (p) => /tests?/i.test(p),
    comoEngancharla:
      'Un `XCTestCase` que cargue `casos-dia-del-hijo.json` desde el repositorio ' +
      '(o como recurso del bundle de pruebas), recorra `casos` y compare las tres ' +
      'columnas. Es la pieza que a NEXARA le falta: su verificador no mira iOS y iOS ' +
      'no tiene ni una prueba.',
    quienLoEscribe: 'el agente de iOS',
  },
];

function revisarEspejoNativo(espejo) {
  if (!existsSync(espejo.raiz)) return { estado: 'FALTA' };

  const fuentes = archivosBajo(espejo.raiz, espejo.extension);
  const deProduccion = fuentes.filter((p) => !espejo.esPrueba(p));
  const pruebas = fuentes.filter((p) => espejo.esPrueba(p));

  if (deProduccion.length === 0) return { estado: 'FALTA', raizExisteVacia: true };

  // Vocabulario: se busca en el archivo de dominio si se sabe cuál es; si no,
  // en todo el código de producción del espejo.
  const candidatos =
    espejo.fuente && existsSync(espejo.fuente) ? [espejo.fuente] : deProduccion;
  const identificadores = new Set();
  for (const p of candidatos) {
    for (const id of identificadoresNormalizados(readFileSync(p, 'utf8'))) identificadores.add(id);
  }
  const clave = (t) => t.replace(/_/g, '').toUpperCase();
  const faltan = TOKENS_VOCABULARIO.filter((t) => !identificadores.has(clave(t)));

  const enganchadas = pruebas.filter((p) => readFileSync(p, 'utf8').includes(NOMBRE_TABLA));

  return {
    estado: 'PRESENTE',
    fuenteMirada: candidatos.map(rel),
    faltanDelVocabulario: faltan,
    pruebas: pruebas.length,
    enganchadas: enganchadas.map(rel),
  };
}

/* ══════════════════════════════════════════════════════════════════════════
   El informe
   ══════════════════════════════════════════════════════════════════════════ */

const web = await correrEspejoWeb();

let divergencias = 0; // rompen siempre
let deudasVivas = 0; // avisan; rompen en --estricto
let deudasSaldadas = 0; // rompen: la lista de deuda tiene que encoger
let pendientes = 0; // avisan; rompen en --estricto
const deudasUsadas = new Set();

const conDefecto = CASOS.filter((c) => c.defectoReal).length;

di('');
di('╔══════════════════════════════════════════════════════════════════════════════════════════╗');
di('║  PARIDAD MÓVIL — «¿entró mi hijo hoy?», la misma respuesta en los tres espejos            ║');
di('╚══════════════════════════════════════════════════════════════════════════════════════════╝');
di('');
di(`Tabla: ${rel(RUTA_TABLA)}`);
di(`       ${CASOS.length} casos, ${conDefecto} de ellos nacidos de un defecto que llegó a producción.`);
di('');

/* ── El espejo que se ejecuta ──────────────────────────────────────────── */

di('───────────────────────────────────────────────────────────────────────────────────────────');
di(`espejo web (TypeScript)   ${rel(RUTA_WEB)}`);
di('  EJECUTADO — se le pasan los casos y se compara lo que responde.');
di('');

if (!web.presente) {
  pendientes++;
  di(`  ${AVISO} FALTA: ${rel(RUTA_WEB)} no existe. Eso no es una divergencia: no hay qué comparar.`);
} else {
  let cuadran = 0;
  const aDetallar = [];
  for (const caso of CASOS) {
    const { proyectado, bruto } = web.resultados.get(caso.id);
    const deuda = deudaDe('web', caso.id);
    const igualALaTabla = mismaRespuesta(proyectado, caso.esperado);

    if (igualALaTabla && !deuda) {
      cuadran++;
      continue;
    }
    if (igualALaTabla && deuda) {
      deudasSaldadas++;
      deudasUsadas.add(`web|${caso.id}`);
      aDetallar.push({ tipo: 'SALDADA', caso, proyectado, bruto, deuda });
      continue;
    }
    if (deuda && mismaRespuesta(proyectado, deuda.dice)) {
      deudasVivas++;
      deudasUsadas.add(`web|${caso.id}`);
      aDetallar.push({ tipo: 'DEUDA', caso, proyectado, bruto, deuda });
      continue;
    }
    divergencias++;
    if (deuda) deudasUsadas.add(`web|${caso.id}`);
    aDetallar.push({ tipo: 'DIVERGE', caso, proyectado, bruto, deuda });
  }

  di(`  ${OK} ${cuadran} de ${CASOS.length} cuadran con la tabla.`);
  if (deudasVivas) di(`  ${AVISO} ${deudasVivas} con divergencia ya registrada en ${rel(RUTA_DEUDA)}.`);
  if (deudasSaldadas) di(`  ${AVISO} ${deudasSaldadas} deuda(s) saldada(s): la lista está desfasada.`);
  if (divergencias) di(`  ${MAL} ${divergencias} divergencia(s) que nadie había anotado.`);

  for (const d of aDetallar) {
    di('');
    if (d.tipo === 'DIVERGE') {
      di(`  ${MAL} SE SEPARARON — caso «${d.caso.id}»`);
      di(`      la tabla dice : ${enCristiano(d.caso.esperado)}`);
      di(`      la web dice   : ${enCristiano(d.proyectado)}   (${JSON.stringify(d.bruto)})`);
      di(`      difieren en   : ${camposQueDifieren(d.caso.esperado, d.proyectado).join(', ')}`);
      if (d.deuda) {
        di(`      ojo           : había una deuda registrada para este caso, pero decía`);
        di(`                      «${enCristiano(d.deuda.dice)}». La divergencia se MOVIÓ.`);
      }
      di(parrafo(`por qué importa: ${d.caso.porQueImporta}`, '      '));
      di(`      dónde mirar   : ${rel(RUTA_WEB)} → estadoDelDia / puntualidadDe`);
    } else if (d.tipo === 'DEUDA') {
      di(`  ${AVISO} DEUDA REGISTRADA — caso «${d.caso.id}»`);
      di(`      la tabla dice : ${enCristiano(d.caso.esperado)}`);
      di(`      la web dice   : ${enCristiano(d.proyectado)}`);
      di(parrafo(`por qué sigue así: ${d.deuda.porQue}`, '      '));
      di(`      lo arregla    : ${d.deuda.duenio}`);
    } else {
      di(`  ${AVISO} DEUDA SALDADA — caso «${d.caso.id}»`);
      di(`      Buenas noticias: la web ya contesta ${enCristiano(d.caso.esperado)}, como la tabla.`);
      di(`      Acción: borra la entrada «${d.caso.id}» de ${rel(RUTA_DEUDA)}.`);
      di('      Se rompe a propósito. Una lista de deuda que no encoge deja de ser una');
      di('      lista de deuda y pasa a ser un sitio donde esconder divergencias nuevas.');
    }
  }
}

/* ── Deudas apuntadas para casos que ya nadie evalúa ───────────────────── */

const huerfanas = (deudaArchivo.deudas ?? []).filter(
  (d) => d.espejo === 'web' && !deudasUsadas.has(`web|${d.caso}`),
);
if (huerfanas.length && web.presente) {
  di('');
  for (const h of huerfanas) {
    deudasSaldadas++;
    di(`  ${AVISO} DEUDA HUÉRFANA — «${h.caso}» está anotada pero no se llegó a evaluar.`);
    di(`      Bórrala de ${rel(RUTA_DEUDA)} o comprueba que el caso sigue en la tabla.`);
  }
}

/* ── Los espejos nativos ───────────────────────────────────────────────── */

for (const espejo of ESPEJOS_NATIVOS) {
  const r = revisarEspejoNativo(espejo);
  di('');
  di('───────────────────────────────────────────────────────────────────────────────────────────');
  di(`${espejo.titulo}   ${rel(espejo.raiz)}`);

  if (r.estado === 'FALTA') {
    pendientes++;
    di('  FALTA — todavía no hay espejo que comparar.');
    di('');
    di(`  ${AVISO} PENDIENTE, no divergencia. ${rel(espejo.raiz)} ${r.raizExisteVacia ? 'existe pero no tiene código de dominio' : 'no existe'}.`);
    di(`      Lo escribe ${espejo.quienLoEscribe}. Cuando aparezca, este verificador lo revisa solo.`);
    di(parrafo(`cómo engancharlo: ${espejo.comoEngancharla}`, '      '));
    continue;
  }

  di('  LEÍDO, NO EJECUTADO — este verificador no arranca la JVM ni un simulador.');
  di('');

  if (r.faltanDelVocabulario.length === 0) {
    di(`  ${OK} Declara el vocabulario entero: ${TOKENS_VOCABULARIO.join(', ')}.`);
  } else {
    divergencias++;
    di(`  ${MAL} SE SEPARARON — al espejo le faltan estados del vocabulario`);
    di(`      no aparecen  : ${r.faltanDelVocabulario.join(', ')}`);
    di(`      mirado en    : ${r.fuenteMirada.join(', ')}`);
    di(parrafo(
      'Un estado que no se nombra es un estado que no se decide. Así empezó el defecto ' +
        'de las 1.868 entradas de preescolar: la puntualidad tenía tres valores y el código ' +
        'que la pintaba tenía dos ramas.',
      '      ',
    ));
  }

  if (r.enganchadas.length > 0) {
    di(`  ${OK} ${r.enganchadas.length} prueba(s) de este espejo leen la tabla: ${r.enganchadas.join(', ')}`);
  } else {
    pendientes++;
    di(`  ${AVISO} PENDIENTE: ninguna de sus ${r.pruebas} prueba(s) lee ${NOMBRE_TABLA}.`);
    di('      Mientras siga así, de este espejo solo se comprueba el vocabulario que declara,');
    di('      NO lo que decide. Es la diferencia entre «parece que dice lo mismo» y «dice lo mismo».');
    di(parrafo(`cómo engancharla: ${espejo.comoEngancharla}`, '      '));
  }
}

/* ── Veredicto ─────────────────────────────────────────────────────────── */

di('');
di('───────────────────────────────────────────────────────────────────────────────────────────');

const rompeEstricto = ESTRICTO && (deudasVivas > 0 || pendientes > 0);
const falla = divergencias > 0 || deudasSaldadas > 0 || rompeEstricto;

if (!falla) {
  di(`${OK} PARIDAD EN ORDEN — ningún espejo se ha separado de la tabla.`);
  if (deudasVivas || pendientes) {
    di('');
    di(`   Con ${deudasVivas} divergencia(s) ya registrada(s) y ${pendientes} pendiente(s).`);
    di('   No rompen el `npm test` porque están escritas y tienen dueño, pero se leen arriba');
    di('   en cada ejecución a propósito: la deuda que no se ve es la que se queda.');
  }
} else if (divergencias > 0) {
  di(`${MAL} PARIDAD ROTA — ${divergencias} divergencia(s) sin registrar.`);
  di('');
  di('   Un espejo decidió distinto que los otros y nadie lo anotó. Arriba está qué contesta');
  di('   cada uno y dónde mirar. Si la divergencia es deliberada y tiene dueño, se anota en');
  di(`   ${rel(RUTA_DEUDA)} con su motivo; si no, se arregla el espejo.`);
} else if (deudasSaldadas > 0) {
  di(`${MAL} LA LISTA DE DEUDA ESTÁ DESFASADA — ${deudasSaldadas} entrada(s) que sobran.`);
  di('   No hay ninguna divergencia nueva. Borra las líneas que dice el informe.');
} else {
  di(`${MAL} MODO ESTRICTO — ${deudasVivas} deuda(s) y ${pendientes} pendiente(s) sin cerrar.`);
  di('   Sin `--estricto` esto no rompe nada.');
}
di('');

volcar();
process.exit(falla ? 1 : 0);
