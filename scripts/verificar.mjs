#!/usr/bin/env node
// Corre las mismas verificaciones de siempre (`npm run typecheck` y `npm run test`)
// y enseña solo lo que hace falta leer: un renglón por paso si pasó, y las
// pruebas que fallaron si no. La salida completa queda en `.verificar/`.
//
// Por qué existe: `npm run test` sin terminal imprime ~240 KB (siete renglones
// por cada prueba que pasa). Un agente paga cada renglón; una persona no los lee.
// No cambia qué se verifica: llama a los mismos scripts y devuelve su mismo código.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR_LOG = join(RAIZ, '.verificar');
const TOPE_RENGLONES = 300;

const PASOS = [
  { nombre: 'typecheck', script: 'typecheck' },
  { nombre: 'test', script: 'test' },
];

function correr(script) {
  return new Promise((resolve) => {
    const hijo = spawn(`npm run ${script}`, {
      cwd: RAIZ,
      shell: true,
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
    });
    const trozos = [];
    hijo.stdout.on('data', (d) => trozos.push(d));
    hijo.stderr.on('data', (d) => trozos.push(d));
    hijo.on('close', (codigo) => resolve({ codigo: codigo ?? 1, salida: Buffer.concat(trozos).toString('utf8') }));
  });
}

/** Cuenta las pruebas que pasaron: las de node:test (TAP) y las de Jest. */
export function contarPruebas(salida) {
  let total = 0;
  for (const m of salida.matchAll(/^# pass (\d+)$/gm)) total += Number(m[1]);
  for (const m of salida.matchAll(/^Tests:\s+(?:.*?,\s*)?(\d+) passed/gm)) total += Number(m[1]);
  return total;
}

/**
 * De la salida de un paso que falló deja lo que explica la falla: quita cada
 * prueba que pasó (con su bloque de TAP), los `PASS` de Jest, los contadores y,
 * si Jest no falló, los avisos de Nest.
 * Todo lo demás (pruebas que fallan, errores de tsc, trazas) se queda.
 */
export function soloFallas(salida) {
  const fuera = [];
  let enBloqueDeOk = false;
  // Las pruebas de la API que pasan escriben avisos de Nest a propósito; solo importan si Jest falló.
  const jestFallo = /^FAIL /m.test(salida);
  for (const linea of salida.split(/\r?\n/)) {
    if (/^\s*ok \d+ /.test(linea)) {
      enBloqueDeOk = true;
      continue;
    }
    if (enBloqueDeOk) {
      // Tras un `ok` viene su bloque YAML (`---` … `...`); se va con él.
      if (/^\s*(---|\.\.\.|duration_ms:|type:)/.test(linea)) continue;
      enBloqueDeOk = false;
    }
    if (/^\s*# Subtest: /.test(linea)) continue;
    if (/^PASS /.test(linea)) continue;
    if (!jestFallo && /^\[Nest\] /.test(linea)) continue;
    if (/^# fail 0$/.test(linea)) continue;
    if (/^TAP version|^\s*\d+\.\.\d+$|^# (tests|suites|pass|cancelled|skipped|todo|duration_ms) /.test(linea)) continue;
    if (linea.trim() === '' && fuera.at(-1) === '') continue;
    fuera.push(linea.trimEnd() === '' ? '' : linea);
  }
  return fuera;
}

async function main() {
  mkdirSync(DIR_LOG, { recursive: true });
  for (const paso of PASOS) {
    const inicio = Date.now();
    const { codigo, salida } = await correr(paso.script);
    const segundos = ((Date.now() - inicio) / 1000).toFixed(0);
    const log = join(DIR_LOG, `${paso.nombre}.log`);
    writeFileSync(log, salida);
    if (codigo === 0) {
      const n = contarPruebas(salida);
      console.log(`✔ ${paso.nombre} (${segundos} s${n ? `, ${n} pruebas` : ''})`);
      continue;
    }
    const fallas = soloFallas(salida);
    console.log(`✖ ${paso.nombre} falló (código ${codigo}, ${segundos} s). Salida completa: .verificar/${paso.nombre}.log`);
    console.log(fallas.slice(0, TOPE_RENGLONES).join('\n'));
    if (fallas.length > TOPE_RENGLONES) {
      console.log(`… ${fallas.length - TOPE_RENGLONES} renglones más en .verificar/${paso.nombre}.log`);
    }
    process.exit(codigo);
  }
  console.log('Verificaciones en verde.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
