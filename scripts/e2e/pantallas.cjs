/**
 * Recorre las pantallas de la web con la API REAL y datos reales, entrando por
 * el formulario de acceso como cada papel: las rutas de la lista MÁS todas las
 * de su propio menú. Falla si una pantalla truena, pinta un error, la API
 * contesta 5xx o 4xx, o el papel ve un «No tienes permiso» o un 403: cada quien
 * ve solo lo que le toca, y lo que no le toca ni se pide ni se pinta (Adam,
 * 04-12-2026). Un destino de su menú que contesta 403 es una falla, y también lo es que el menú ofrezca lo que
 * la API le niega (la dirección con nivel o carrera no ve Colegiaturas, ni botones de cobrar en Cobranza).
 *
 *   E2E_WEB=http://localhost:3478 E2E_PASSWORD=... node scripts/e2e/pantallas.cjs
 *
 * Usa el Chrome instalado (playwright-core del capataz o de la máquina).
 */
const ruta = (() => {
  for (const r of ['playwright', 'C:/dev/scripts/capataz/node_modules/playwright-core']) {
    try { return require(r); } catch { /* sigue */ }
  }
  throw new Error('No encuentro playwright');
})();
const { chromium } = ruta;

const WEB = process.env.E2E_WEB ?? 'http://localhost:3478';
const PASS = process.env.E2E_PASSWORD;
const ALUMNO = process.env.E2E_ALUMNO; // correo de la cuenta de alumno creada por flujos.mjs
const SOLO = process.env.E2E_SOLO?.split(',').map((c) => c.trim()).filter(Boolean); // recorrer solo estas cuentas
const DIRECCION = process.env.E2E_DIRECCION; // dirección de PRIMARIA que crea flujos.mjs (la demo coordina los cinco niveles)

// Una dirección con nivel o carrera lee en Cobranza solo los adeudos de su recorte y no ve Colegiaturas (Adam,
// 05-12-2026): su menú no ofrece lo que la API le niega, y en Cobranza no hay botones de cobrar, condonar ni emitir.
const DIRECCION_RECORTADA = { sinMenu: ['/colegiaturas'], sinBotones: /^(Cobrar|Condonar|Emitir cargos)/i };

const papeles = [
  ['admin@e2e.test', ['/', '/alumnos', '/familias', '/aula', '/boletas', '/colegiaturas', '/cobranza', '/asistencia', '/inasistencia', '/justificantes', '/calendario', '/usuarios', '/bitacora', '/privacidad', '/academico', '/visitas', '/avisos', '/reglas', '/acceso', '/conducta', '/horario']],
  ['director@acceso-escuelas.mx', ['/', '/alumnos', '/cobranza', '/aula', '/boletas', '/conducta'], DIRECCION_RECORTADA],
  ...(DIRECCION ? [[DIRECCION, ['/', '/alumnos', '/cobranza', '/aula', '/boletas'], DIRECCION_RECORTADA]] : []),
  ['docente@acceso-escuelas.mx', ['/', '/docente', '/aula', '/asistencia', '/boletas', '/calendario', '/conducta', '/horario']],
  ['tutor@acceso-escuelas.mx', ['/', '/familia', '/familia/avisos', '/familia/justificantes', '/familia/preferencias', '/colegiaturas', '/horario']],
  ['recepcion@acceso-escuelas.mx', ['/', '/visitas']],
  ...(ALUMNO ? [[ALUMNO, ['/', '/mi-aula', '/colegiaturas', '/horario']]] : []),
];

(async () => {
  if (!PASS) throw new Error('Falta E2E_PASSWORD');
  const b = await chromium.launch({ channel: 'chrome' });
  const fallas = [];
  const avisos = new Set();
  let vistas = 0;
  for (const [correo, rutas, reglas = {}] of papeles) {
    if (SOLO && !SOLO.includes(correo)) continue;
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    const pg = await ctx.newPage();
    let actual = '';
    const anota = (que) => fallas.push(`${correo} ${actual}: ${que}`);
    pg.on('pageerror', (e) => anota(`excepción ${e.message.slice(0, 200)}`));
    pg.on('response', (r) => {
      const u = r.url();
      if (!u.includes('/api/')) return;
      const s = r.status();
      // 401 es sesión; 403 ya no se tolera: una pantalla de su menú no pide lo que su papel
      // no puede ver. El 404 queda de aviso (un recurso que no existe no siempre es error).
      if (s >= 500 || (s >= 400 && s !== 401 && s !== 404)) {
        anota(`API ${s} ${r.request().method()} ${u.replace(/^.*\/api/, '')}`);
      } else if (s === 404) {
        avisos.add(`${correo} ${actual}: ${s} ${r.request().method()} ${u.replace(/^.*\/api/, '').replace(/[a-z0-9]{20,}/g, ':id')}`);
      }
    });
    actual = '/login';
    await pg.goto(`${WEB}/`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await pg.getByLabel(/correo/i).fill(correo);
    await pg.getByLabel(/contraseña/i).fill(PASS);
    await pg.getByRole('button', { name: /entrar/i }).click();
    await pg.waitForFunction(() => !!localStorage.getItem('token'), null, { timeout: 30000 }).catch(() => anota('no entró'));
    // Su menú: todo lo que se le ofrece tiene que abrirle sin 403.
    await pg.goto(`${WEB}/`, { waitUntil: 'networkidle', timeout: 180000 }).catch(() => {});
    const delMenu = await pg.evaluate(() =>
      [...document.querySelectorAll('nav a[href^="/"], aside a[href^="/"]')].map((a) => a.getAttribute('href')),
    );
    // Lo que su papel no puede usar no se le ofrece: ni en el menú ni en los atajos de la portada.
    const enPortada = await pg.evaluate(() => [...document.querySelectorAll('main a[href^="/"]')].map((a) => a.getAttribute('href')));
    for (const prohibido of reglas.sinMenu ?? []) {
      actual = '/';
      if (delMenu.includes(prohibido)) anota(`el menú le ofrece ${prohibido}, que la API le niega`);
      if (enPortada.some((h) => h === prohibido || h.startsWith(`${prohibido}?`))) {
        anota(`la portada le ofrece ${prohibido}, que la API le niega`);
      }
    }
    for (const r of [...new Set([...rutas, ...delMenu])]) {
      actual = r;
      await pg.goto(`${WEB}${r}`, { waitUntil: 'networkidle', timeout: 180000 }).catch((e) => anota(`no carga ${e.message.slice(0, 80)}`));
      await pg.waitForTimeout(800);
      vistas++;
      const texto = await pg.evaluate(() => document.body.innerText);
      if (/Application error|Unhandled Runtime Error|Algo salió mal|No se pudo cargar/i.test(texto)) {
        anota(`la pantalla muestra un error: ${texto.match(/(Application error|Unhandled Runtime Error|Algo salió mal|No se pudo cargar)[^\n]*/i)?.[0]}`);
      }
      if (/No tienes permiso|Lo puede hacer:|reservada a otros roles/i.test(texto)) {
        anota('la pantalla le enseña un bloque sin permiso');
      }
      if (reglas.sinBotones) {
        const botones = await pg.evaluate(() => [...document.querySelectorAll('button')].map((b) => (b.innerText || '').trim()));
        const sobra = botones.find((t) => reglas.sinBotones.test(t));
        if (sobra) anota(`la pantalla le enseña el botón «${sobra}», que la API le niega`);
      }
    }
    console.log(`${correo}: ${new Set([...rutas, ...delMenu]).size} pantallas (${delMenu.length} de su menú)`);
    await ctx.close();
  }
  await b.close();
  console.log(`\n${vistas} pantallas recorridas; ${fallas.length} problemas.`);
  for (const f of fallas) console.log('  - ' + f);
  if (avisos.size) {
    console.log(`
${avisos.size} respuestas 404 para revisar:`);
    for (const a of avisos) console.log('  · ' + a);
  }
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
