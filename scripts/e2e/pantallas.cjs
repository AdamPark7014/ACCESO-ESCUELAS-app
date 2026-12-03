/**
 * Recorre las pantallas de la web con la API REAL y datos reales, entrando por
 * el formulario de acceso como cada papel. Falla si una pantalla truena, pinta
 * un error, o si la API contesta 5xx (o 4xx que no sean de permisos esperados).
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

const papeles = [
  ['admin@e2e.test', ['/', '/alumnos', '/familias', '/aula', '/boletas', '/colegiaturas', '/cobranza', '/asistencia', '/inasistencia', '/justificantes', '/calendario', '/usuarios', '/bitacora', '/privacidad', '/academico', '/visitas', '/avisos', '/reglas', '/acceso', '/conducta', '/horario']],
  ['director@acceso-escuelas.mx', ['/', '/alumnos', '/colegiaturas', '/aula', '/boletas', '/conducta']],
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
  for (const [correo, rutas] of papeles) {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
    const pg = await ctx.newPage();
    let actual = '';
    const anota = (que) => fallas.push(`${correo} ${actual}: ${que}`);
    pg.on('pageerror', (e) => anota(`excepción ${e.message.slice(0, 200)}`));
    pg.on('response', (r) => {
      const u = r.url();
      if (!u.includes('/api/')) return;
      const s = r.status();
      // 401 y 403 son respuestas legítimas de permisos; lo demás 4xx/5xx es un contrato roto.
      if (s >= 500 || (s >= 400 && s !== 401 && s !== 403 && s !== 404)) {
        anota(`API ${s} ${r.request().method()} ${u.replace(/^.*\/api/, '')}`);
      } else if (s === 404 || s === 403) {
        // No siempre es un error (un recurso que no existe, un papel sin permiso),
        // pero una pantalla que pide algo que su papel no puede ver es un hueco.
        avisos.add(`${correo} ${actual}: ${s} ${r.request().method()} ${u.replace(/^.*\/api/, '').replace(/[a-z0-9]{20,}/g, ':id')}`);
      }
    });
    actual = '/login';
    await pg.goto(`${WEB}/`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await pg.getByLabel(/correo/i).fill(correo);
    await pg.getByLabel(/contraseña/i).fill(PASS);
    await pg.getByRole('button', { name: /entrar/i }).click();
    await pg.waitForFunction(() => !!localStorage.getItem('token'), null, { timeout: 30000 }).catch(() => anota('no entró'));
    for (const r of rutas) {
      actual = r;
      await pg.goto(`${WEB}${r}`, { waitUntil: 'networkidle', timeout: 180000 }).catch((e) => anota(`no carga ${e.message.slice(0, 80)}`));
      await pg.waitForTimeout(800);
      vistas++;
      const texto = await pg.evaluate(() => document.body.innerText);
      if (/Application error|Unhandled Runtime Error|Algo salió mal|No se pudo cargar/i.test(texto)) {
        anota(`la pantalla muestra un error: ${texto.match(/(Application error|Unhandled Runtime Error|Algo salió mal|No se pudo cargar)[^\n]*/i)?.[0]}`);
      }
    }
    console.log(`${correo}: ${rutas.length} pantallas`);
    await ctx.close();
  }
  await b.close();
  console.log(`\n${vistas} pantallas recorridas; ${fallas.length} problemas.`);
  for (const f of fallas) console.log('  - ' + f);
  if (avisos.size) {
    console.log(`
${avisos.size} respuestas 403/404 para revisar:`);
    for (const a of avisos) console.log('  · ' + a);
  }
  process.exit(fallas.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
