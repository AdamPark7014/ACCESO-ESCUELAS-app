import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';

import { MATRIZ_CAPACIDADES, type Capacidad } from './acceso';

/**
 * Contrato matriz ↔ API, leído del código de los controladores.
 *
 * El recorrido de pantallas del 02-12-2026 encontró cuatro 403 que ninguna
 * prueba unitaria veía: la web pedía rutas que su papel no podía abrir porque
 * la matriz (lo que la web decide pedir) y los `@Roles` (lo que la API deja
 * pasar) se habían separado. Esta prueba vuelve ese error un chequeo.
 */

const aqui = dirname(fileURLToPath(import.meta.url));
const API = resolve(aqui, '../../../apps/api/src');

function controladores(): string[] {
  const salida: string[] = [];
  (function recorrer(d: string) {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) recorrer(p);
      else if (p.endsWith('.controller.ts')) salida.push(p);
    }
  })(API);
  return salida;
}

const sinSuper = (roles: readonly string[]) => roles.filter((r) => r !== 'SUPER_ADMIN').sort();
const rolesDe = (texto: string) => [...texto.matchAll(/'(\w+)'/g)].map((m) => m[1]!);

/** Roles del `@Roles(...)` que precede a la ruta `@<Verbo>('<ruta>')` de un archivo. */
function rolesDeRuta(archivo: string, verbo: string, ruta: string): string[] {
  const s = readFileSync(join(API, archivo), 'utf8');
  const i = s.indexOf(`@${verbo}('${ruta}')`);
  assert.ok(i > 0, `no encuentro @${verbo}('${ruta}') en ${archivo}`);
  const antes = s.slice(0, i);
  const j = antes.lastIndexOf('@Roles(');
  assert.ok(j > 0, `@${verbo}('${ruta}') sin @Roles`);
  return rolesDe(antes.slice(j, antes.indexOf(')', j)));
}

/**
 * Rutas cuyo `@Roles` difiere a propósito de la capacidad que las ampara.
 * Cada una dice por qué; una diferencia nueva sin explicación pone roja la prueba.
 */
const DIFERENCIAS_A_PROPOSITO: Record<string, string> = {
  // La lista completa del grupo es dato de terceros: el tutor ve asistencia
  // (la de sus hijos, en GET asistencia) pero no el roster. La pantalla no se lo pide.
  'asistencia/roster|puedeVerAsistencia': 'tutor sin roster',
  // El servidor recorta al tutor a sus hijos; la pantalla de plantel no es suya.
  '|puedeVerInasistencia': 'tutor por API, sin pantalla',
  // A-17 (05-12-2026): el alumno abre SU boleta publicada (`GET boletas` y `GET alumnos/:id/boletas`, con
  // ALUMNO). Estas dos son lo que el maestro CAPTURA —calificaciones sueltas y promedios del ciclo, antes
  // de publicar—: el alumno no las ve; su vista de lo capturado es `mi-aula/calificaciones`.
  'alumnos/:alumnoId/calificaciones|puedeVerBoletas': 'alumno solo ve boletas publicadas, no lo capturado',
  'ciclos/:cicloId/alumnos/:alumnoId/promedios|puedeVerBoletas': 'alumno solo ve boletas publicadas, no lo capturado',
};

describe('contrato matriz ↔ API', () => {
  it('cada @Roles amparado por una capacidad concede lo mismo que la matriz', () => {
    const re = /@Roles\(([^)]*)\)\s*(?:\/\/[^\n]*\n\s*)*@Ambito\(\.\.\.AMBITO_DE_CAPACIDAD\.(\w+)\)\s*(?:\/\/[^\n]*\n\s*)*(?:@\w+\('([^']*)'\))?/g;
    const distintos: string[] = [];
    let pares = 0;
    for (const archivo of controladores()) {
      for (const m of readFileSync(archivo, 'utf8').matchAll(re)) {
        pares++;
        const cap = m[2] as Capacidad;
        const matriz = MATRIZ_CAPACIDADES[cap];
        assert.ok(matriz, `${cap} no existe en la matriz`);
        const api = sinSuper(rolesDe(m[1]!));
        if (api.join() === sinSuper(matriz).join()) continue;
        const clave = `${m[3] ?? ''}|${cap}`;
        if (DIFERENCIAS_A_PROPOSITO[clave] || DIFERENCIAS_A_PROPOSITO[`|${cap}`]) continue;
        distintos.push(`${archivo.replace(API, '')} ${clave}: API ${api} ≠ matriz ${sinSuper(matriz)}`);
      }
    }
    assert.ok(pares >= 10, `solo ${pares} pares leídos: ¿cambió la forma de los decoradores?`);
    assert.deepEqual(distintos, []);
  });

  it('salud de lectores: la web solo la pide a quien la API deja pasar', () => {
    const cap = sinSuper(MATRIZ_CAPACIDADES.puedeVerSaludLectores);
    assert.deepEqual(sinSuper(rolesDeRuta('escuela/escuela.controller.ts', 'Get', 'reenrolamiento-pendiente')), cap);
    assert.deepEqual(sinSuper(rolesDeRuta('hikvision/controllers/plataforma.controller.ts', 'Get', 'conexion')), cap);
    assert.ok(!cap.includes('RECEPCION'), 'recepción ve la caseta, no la salud de los lectores');
  });

  it('el maestro lee los ciclos para saber qué periodo está abierto', () => {
    assert.ok(MATRIZ_CAPACIDADES.puedeListarCiclos.includes('DOCENTE'));
    assert.ok(rolesDeRuta('escuela/escuela.controller.ts', 'Get', 'ciclos').includes('DOCENTE'));
  });

  it('el alumno lee la marca de su colegio', () => {
    const s = readFileSync(join(API, 'escuela/marca.controller.ts'), 'utf8');
    const i = s.indexOf('@Get()');
    const roles = rolesDe(s.slice(s.lastIndexOf('@Roles(', i), i));
    assert.ok(roles.includes('ALUMNO'), 'sin ALUMNO el alumno ve la marca de la plataforma');
  });
});
