#!/usr/bin/env node
/**
 * Servidor simulado para las capturas de iOS (06-12-2026).
 *
 * El Mac de GitHub Actions no tiene Postgres ni la API. Para ver la app de iOS con datos, se graban las respuestas
 * de la API local, que corre sobre los datos de simulación (ficticios, `@sim.quillslate.com`). Luego el runner las
 * sirve tal cual. Android y iOS piden las mismas rutas (lo vigila `paridad:movil`), así que basta recorrer los
 * flujos en el emulador de Android con este proxy en medio.
 *
 * QuillSlate «solo accesos» (11-12-2026): `respuestas.json` solo trae lo que la API conserva (familia, asistencia,
 * jornada, colegiaturas, mis cursos del maestro). Lo que ya no existe (aula, tareas, notas, horario, mensajes) se
 * quitó de las respuestas y de las apps.
 *
 *   node scripts/capturas-ios/servidor-simulado.mjs grabar --destino http://localhost:3477 --puerto 3480
 *   node scripts/capturas-ios/servidor-simulado.mjs servir --puerto 4010
 *
 * Qué se guarda en `respuestas.json`:
 *   - cada respuesta, con la llave `rol|MÉTODO /ruta?consulta`;
 *   - el login de cada correo, con el token cambiado por `simulado-<rol>`.
 * Nunca se guardan contraseñas, encabezados ni el token real. Al servir, el rol sale del token, así el mismo
 * `GET /me` contesta distinto a la familia, al alumno y al maestro.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const ARCHIVO = path.join(AQUI, 'respuestas.json');

const args = process.argv.slice(2);
const modo = args[0];
const opcion = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};

function cargar() {
  return fs.existsSync(ARCHIVO) ? JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) : { logins: {}, respuestas: {} };
}

function leerCuerpo(req) {
  return new Promise((ok) => {
    const trozos = [];
    req.on('data', (t) => trozos.push(t));
    req.on('end', () => ok(Buffer.concat(trozos)));
  });
}

function tokenDe(req) {
  const h = req.headers.authorization ?? '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

/** El primer valor de texto llamado `token`, `accessToken` o parecido: así se cambia sin conocer la forma exacta. */
function cambiarTokens(obj, nuevo, vistos = []) {
  if (!obj || typeof obj !== 'object') return obj;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string' && /token/i.test(k)) {
      vistos.push(v);
      obj[k] = nuevo;
    } else if (typeof v === 'object') cambiarTokens(v, nuevo, vistos);
  }
  return obj;
}

function rolDe(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (typeof obj.rol === 'string') return obj.rol;
  for (const v of Object.values(obj)) {
    const r = typeof v === 'object' ? rolDe(v) : null;
    if (r) return r;
  }
  return null;
}

function grabar() {
  const destino = opcion('destino', 'http://localhost:3477');
  const puerto = Number(opcion('puerto', 3480));
  const datos = cargar();
  const rolDelToken = new Map();
  let pendiente = null;
  const guardar = () => {
    clearTimeout(pendiente);
    pendiente = setTimeout(() => fs.writeFileSync(ARCHIVO, JSON.stringify(datos, null, 1) + '\n'), 300);
  };

  http
    .createServer(async (req, res) => {
      const cuerpo = await leerCuerpo(req);
      const encabezados = { ...req.headers, host: new URL(destino).host };
      delete encabezados['content-length'];
      const r = await fetch(destino + req.url, {
        method: req.method,
        headers: encabezados,
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : cuerpo,
      });
      const texto = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' });
      res.end(texto);

      const tipo = r.headers.get('content-type') ?? '';
      if (!tipo.includes('json')) return;
      let json;
      try {
        json = JSON.parse(texto.toString('utf8'));
      } catch {
        return;
      }
      const ruta = req.url.replace(/^\/api/, '');
      if (req.method === 'POST' && ruta === '/auth/login' && r.ok) {
        const rol = rolDe(json) ?? 'DESCONOCIDO';
        const reales = [];
        cambiarTokens(json, `simulado-${rol}`, reales);
        for (const t of reales) rolDelToken.set(t, rol);
        const correo = JSON.parse(cuerpo.toString('utf8') || '{}').correo ?? JSON.parse(cuerpo.toString('utf8') || '{}').email;
        if (correo) datos.logins[correo.toLowerCase()] = { rol, respuesta: json };
        console.log(`login ${rol}`);
        guardar();
        return;
      }
      const rol = rolDelToken.get(tokenDe(req));
      // Los 403/404 también: la app decide con ellos (al alumno cuya familia paga, la API le da 403 en Pagos y la
      // pestaña no aparece). Solo se descartan los fallos del servidor.
      if (!rol || r.status >= 500) return;
      datos.respuestas[`${rol}|${req.method} ${ruta}`] = { estado: r.status, cuerpo: json };
      console.log(`${rol} ${req.method} ${ruta} ${r.status}`);
      guardar();
    })
    .listen(puerto, () => console.log(`Grabando ${destino} en http://localhost:${puerto}`));
}

function servir() {
  const puerto = Number(opcion('puerto', 4010));
  const datos = cargar();
  http
    .createServer(async (req, res) => {
      const cuerpo = await leerCuerpo(req);
      const ruta = req.url.replace(/^\/api/, '');
      const responder = (estado, json) => {
        res.writeHead(estado, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(json));
      };
      if (req.method === 'POST' && ruta === '/auth/login') {
        let correo = '';
        try {
          const b = JSON.parse(cuerpo.toString('utf8') || '{}');
          correo = String(b.correo ?? b.email ?? '').toLowerCase();
        } catch {}
        const login = datos.logins[correo];
        return login ? responder(200, login.respuesta) : responder(401, { message: 'Correo o contraseña incorrectos.' });
      }
      const rol = (tokenDe(req) ?? '').replace(/^simulado-/, '');
      const grabada = datos.respuestas[`${rol}|${req.method} ${ruta}`];
      // SIM_MEDIOS=STRIPE,MERCADOPAGO enciende el pago en línea del estado de cuenta (la grabación lo trae vacío): sirve
      // para capturar el botón de pago de la app. Sin la variable, la respuesta sale tal cual se grabó.
      if (grabada && /\/colegiaturas\/estado-de-cuenta$/.test(ruta) && grabada.estado === 200) {
        // La grabación quedó con fechas de un día concreto: un cargo «que vence hoy» el día de la grabación salía como
        // vencido (o con una fecha de ayer) al día siguiente. Lo ya vencido se queda como se grabó; lo demás vence en
        // cuatro días contados desde ahora, que es lo que dice el aviso «vence el 15 de diciembre» de la misma grabación.
        const vence = new Date(Date.now() + 4 * 86_400_000);
        vence.setUTCHours(5, 59, 0, 0);
        const hijos = (grabada.cuerpo.hijos ?? []).map((h) => ({
          ...h,
          pendientes: (h.pendientes ?? []).map((c) => (c.vencido ? c : { ...c, venceEn: vence.toISOString() })),
        }));
        const medios = process.env.SIM_MEDIOS ? process.env.SIM_MEDIOS.split(',').filter(Boolean) : grabada.cuerpo.mediosEnLinea;
        return responder(200, { ...grabada.cuerpo, hijos, mediosEnLinea: medios });
      }
      if (grabada) return responder(grabada.estado, grabada.cuerpo);
      // La familia, un día entre semana que no se grabó: los pasos de ese día salen de los hijos grabados, así «Hoy»
      // enseña a uno que ya entró, a otro con retardo y a otro que todavía no (las capturas corren cualquier día).
      const diaDeFamilia = req.method === 'GET' && rol === 'TUTOR' && ruta.match(/^(.*)\/asistencia\?fecha=(\d{4}-\d{2}-\d{2})$/);
      if (diaDeFamilia) {
        const [, base, fecha] = diaDeFamilia;
        const diaSemana = new Date(`${fecha}T12:00:00Z`).getUTCDay();
        const hijos = datos.respuestas[`TUTOR|GET ${base}/familia/hijos`]?.cuerpo ?? [];
        if (diaSemana >= 1 && diaSemana <= 5 && hijos.length) {
          const paso = (h, i, hora, clasificacion) => ({
            id: `sim-mc-${fecha}-${i}`, tenantId: h.tenantId, alumnoId: h.id, ocurrioEn: `${fecha}T${hora}:00.000Z`,
            sentido: 'ENTRADA', clasificacion, origen: 'TORNIQUETE', alumno: null,
          });
          const pasos = [];
          if (hijos[0]) pasos.push(paso(hijos[0], 0, '14:05', 'ENTRADA'));
          if (hijos[2]) pasos.push(paso(hijos[2], 2, '14:12', 'RETARDO'));
          return responder(200, pasos);
        }
        return responder(200, []);
      }
      // El maestro, un día entre semana que no se grabó: los pasos de cada grupo salen de su lista (la grabada), con
      // el reparto de siempre: unos sin entrada todavía, la mayoría dentro de la ventana y unos con retardo.
      const delGrupo = req.method === 'GET' && rol === 'DOCENTE'
        && ruta.match(/^(.*)\/asistencia\?fecha=(\d{4}-\d{2}-\d{2})&grupoId=([\w-]+)$/);
      if (delGrupo && process.env.SIM_DIA_SIN_PASOS !== '1') {
        const [, base, fecha, grupo] = delGrupo;
        const diaSemana = new Date(`${fecha}T12:00:00Z`).getUTCDay();
        const lista = datos.respuestas[`DOCENTE|GET ${base}/asistencia/roster?grupoId=${grupo}`]?.cuerpo ?? [];
        if (diaSemana >= 1 && diaSemana <= 5 && lista.length) {
          const niveles = datos.respuestas[`DOCENTE|GET ${base}/jornada`]?.cuerpo?.niveles ?? [];
          const jornada = niveles.find((n) => n.nivel === lista[0].nivel) ?? { entradaDesde: '07:30', entradaHasta: '08:00' };
          const aMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
          const aUtc = (min) => `${fecha}T${String(Math.floor(min / 60) + 6).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00.000Z`;
          const pasos = [];
          lista.forEach((a, i) => {
            const h = (i * 37 + 11) % 100;
            if (h < 20) return;
            const retardo = h >= 87;
            const min = retardo ? aMin(jornada.entradaHasta) + 5 + (h % 15) : aMin(jornada.entradaDesde) + (h % (aMin(jornada.entradaHasta) - aMin(jornada.entradaDesde) + 1));
            pasos.push({
              id: `sim-mc-${fecha}-${a.id}`, tenantId: base.split('/').pop(), alumnoId: a.id, ocurrioEn: aUtc(min),
              sentido: 'ENTRADA', clasificacion: retardo ? 'RETARDO' : 'ENTRADA', origen: 'TORNIQUETE', alumno: null,
            });
          });
          return responder(200, pasos);
        }
      }
      // La asistencia se pide por día y las capturas corren cualquier día: un día no grabado es un día sin pasos.
      if (req.method === 'GET' && /\/asistencia\?fecha=\d{4}-\d{2}-\d{2}$/.test(ruta)) return responder(200, []);
      // Con grupo: la del mismo grupo grabada otro día (los pasos de ese día); si no hay, un día sin pasos.
      const conGrupo = req.method === 'GET' && ruta.match(/^(.*\/asistencia)\?fecha=\d{4}-\d{2}-\d{2}&grupoId=([\w-]+)$/);
      if (conGrupo) {
        const otra = Object.keys(datos.respuestas).find((k) =>
          k.startsWith(`${rol}|GET ${conGrupo[1]}?fecha=`) && k.endsWith(`&grupoId=${conGrupo[2]}`));
        return otra ? responder(datos.respuestas[otra].estado, datos.respuestas[otra].cuerpo) : responder(200, []);
      }
      // Lo que no se grabó: una lectura no grabada es un 404 visible; una escritura se da por buena.
      if (req.method === 'GET') {
        console.log(`sin grabar: ${rol} GET ${ruta}`);
        return responder(404, { message: 'Sin respuesta grabada.' });
      }
      return responder(200, {});
    })
    .listen(puerto, '127.0.0.1', () => console.log(`Servidor simulado en http://127.0.0.1:${puerto}/api`));
}

if (modo === 'grabar') grabar();
else if (modo === 'servir') servir();
else {
  console.error('Uso: servidor-simulado.mjs grabar|servir [--destino URL] [--puerto N]');
  process.exit(2);
}
