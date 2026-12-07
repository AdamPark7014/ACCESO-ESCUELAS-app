import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';

import {
  AMBITO_DE_CAPACIDAD,
  CAPACIDADES,
  CAPACIDADES_SIN_COMODIN_SUPER_ADMIN,
  DESTACADOS_EN_BARRA,
  DESTINOS_NAVEGACION,
  MAXIMO_SIN_MAS,
  ETIQUETA_GRUPO,
  ETIQUETA_ROL,
  GRUPOS_NAVEGACION,
  MATRIZ_CAPACIDADES,
  alumnoVeSuBoleta,
  banderasDe,
  capacidadesDe,
  destacadosDe,
  destinosDe,
  perfilDeUsoDe,
  resolverNavegacion,
  rolEfectivo,
  rolLegible,
  type Capacidad,
} from './acceso';
import { ROLES_USUARIO, type RolUsuario } from './enums';

// El navegador de la web, ejecutado de verdad —no leído, no imitado—. Es la
// mitad del contrato: si alguien toca `permisosDe()` y no toca la matriz de
// aquí, esta prueba se pone roja en CI y no un padre en su teléfono.
import { permisosDe, permisosDeAlumnoPorNivel } from '../../../apps/web/components/ui/permisos';
import { segunOfertaLibre } from '../../../apps/web/lib/oferta-libre';

/* ══════════════════════════════════════════════════════════════════════════
   B1-NAVEGACION — la prueba de contrato entre la web y el endpoint

   ── Qué se está protegiendo ──

   `GET /tenants/:tenantId/me/navegacion` sirve el menú ya resuelto para que
   Android y iOS no vuelvan a copiar `components/ui/permisos.ts` a mano. Eso
   solo vale mientras las dos listas digan lo mismo: el día que se separen, el
   servidor le dirá al teléfono una cosa y el navegador enseñará otra, y nadie
   se enterará hasta que un usuario se choque con un 403 —o peor, con una
   pantalla vacía—.

   En NEXARA esa misma política existe cuatro veces, ~1 170 líneas copiadas a
   mano, y la factura llegó dos veces en producción: un rol entero sin ningún
   panel, y el grupo más numeroso de empleados sin media aplicación teniendo el
   permiso. Su propia auditoría lo resume: «el problema no es que la lista esté
   mal escrita: es que existe en Kotlin».

   ── Por qué se ejecuta el código de la web y no se compara texto ──

   `permisosDe()` se importa y se llama. Comparar el archivo como cadena
   pasaría por bueno un refactor que cambiara el comportamiento sin cambiar las
   líneas que el parser mira. Se importa el módulo entero —arrastra React y MUI
   por `sesion-guard`— y aun así carga en Node sin tocar el DOM, porque
   `permisosDe` es una función pura fuera del hook.

   Los DESTINOS sí se leen del fuente de `navegacion.tsx`: no están exportados
   y no se puede editar `apps/web` en este turno. Pero no se comparan como
   texto: los predicados `ve:` se **evalúan** contra los permisos reales de
   cada rol. Si el fuente cambia de forma y la extracción falla, la prueba
   revienta en vez de callarse. Es el fallo que se quiere.
   ══════════════════════════════════════════════════════════════════════════ */

/** Lo que `permisosDe()` devuelve además de las capacidades. */
const NO_SON_CAPACIDADES = ['rol', 'esTutor', 'esStaff', 'esSuperAdmin'] as const;

const AQUI = dirname(fileURLToPath(import.meta.url));
// La lista vive en `destinos.tsx` desde que la comparten el menú y la paleta
// de comandos; `navegacion.tsx` solo la importa.
const NAVEGACION_TSX = resolve(AQUI, '../../../apps/web/components/destinos.tsx');

/* ─── Extracción de los DESTINOS de la web ──────────────────────────────── */

interface DestinoWeb {
  href: string;
  etiqueta: string;
  grupo: string;
  prioridad: number;
  /** El cuerpo del predicado `ve:`, ya evaluable. */
  ve: (p: Record<string, unknown>) => boolean;
}

/**
 * Quita los comentarios `//` sin destrozar las cadenas.
 *
 * Un `//` dentro de comillas seguiría siendo código; se detecta contando las
 * comillas simples que hay antes en la misma línea. Hoy ningún `href` lleva
 * `//`, pero el día que alguien meta una URL absoluta esto no se lo come.
 */
function sinComentarios(fuente: string): string {
  return fuente
    .split('\n')
    .map((linea) => {
      const i = linea.indexOf('//');
      if (i < 0) return linea;
      const comillasAntes = (linea.slice(0, i).match(/'/g) ?? []).length;
      return comillasAntes % 2 === 0 ? linea.slice(0, i) : linea;
    })
    .join('\n');
}

/** Los objetos de primer nivel de un literal de array, por conteo de llaves. */
function objetosDelArray(cuerpo: string): string[] {
  const salida: string[] = [];
  let profundidad = 0;
  let inicio = -1;
  for (let i = 0; i < cuerpo.length; i += 1) {
    const c = cuerpo[i];
    if (c === '{') {
      if (profundidad === 0) inicio = i;
      profundidad += 1;
    } else if (c === '}') {
      profundidad -= 1;
      if (profundidad === 0 && inicio >= 0) {
        salida.push(cuerpo.slice(inicio, i + 1));
        inicio = -1;
      }
    }
  }
  assert.equal(profundidad, 0, 'Las llaves de DESTINOS no cierran: revisa navegacion.tsx');
  return salida;
}

function exigir(texto: string, patron: RegExp, campo: string): string {
  const m = texto.match(patron);
  // Sin `assert` aquí la prueba se quedaría callada ante un refactor del menú,
  // que es justo el momento en que hace falta que grite.
  assert.ok(
    m,
    `No se pudo leer «${campo}» de una entrada de DESTINOS en navegacion.tsx.\n` +
      `Si el menú de la web cambió de forma, actualiza esta extracción —y de paso ` +
      `comprueba que packages/dominio/src/acceso.ts se movió con él.\n\nEntrada:\n${texto}`,
  );
  return m[1];
}

function leerDestinosDeLaWeb(): DestinoWeb[] {
  const fuente = sinComentarios(readFileSync(NAVEGACION_TSX, 'utf8'));
  // Desde la rebanada 1 de QuillSlate la lista se declara sin `modulo` (se resuelve por ruta justo debajo).
  const desde = fuente.indexOf("const DESTINOS_SIN_MODULO: Array<Omit<Destino, 'modulo'>> = [");
  assert.ok(desde >= 0, "No se encontró `const DESTINOS_SIN_MODULO … = [` en destinos.tsx");
  const hasta = fuente.indexOf('\n];', desde);
  assert.ok(hasta > desde, 'No se encontró el cierre del array DESTINOS en destinos.tsx');

  const objetos = objetosDelArray(fuente.slice(desde, hasta));
  assert.ok(objetos.length > 0, 'DESTINOS de la web salió vacío: la extracción está rota');

  return objetos.map((texto) => {
    const cuerpoVe = exigir(texto, /ve:\s*\(p\)\s*=>\s*([^,\n]+)/, 've');
    return {
      href: exigir(texto, /href:\s*'([^']*)'/, 'href'),
      etiqueta: exigir(texto, /etiqueta:\s*'([^']*)'/, 'etiqueta'),
      grupo: exigir(texto, /grupo:\s*'([^']*)'/, 'grupo'),
      prioridad: Number(exigir(texto, /prioridad:\s*(\d+)/, 'prioridad')),
      ve: new Function('p', `return (${cuerpoVe});`) as DestinoWeb['ve'],
    };
  });
}

const DESTINOS_WEB = leerDestinosDeLaWeb();

/** La ruta de cada clave del paquete, para poder comparar por `href`. */
const RUTA_DE_CLAVE = new Map(DESTINOS_NAVEGACION.map((d) => [d.clave, d.ruta]));

/* ══════════════════════════════════════════════════════════════════════════
   1. Las capacidades: la web y el paquete, rol por rol
   ══════════════════════════════════════════════════════════════════════════ */

describe('contrato con la web — capacidades', () => {
  it('los dos hablan de las mismas capacidades, ni una más ni una menos', () => {
    const enLaWeb = Object.keys(permisosDe('ADMIN'))
      .filter((k) => !(NO_SON_CAPACIDADES as readonly string[]).includes(k))
      .sort();
    const enElPaquete = [...CAPACIDADES].sort();

    // Se comparan los JUEGOS DE CLAVES y no solo los valores a propósito: una
    // capacidad que existe en la web y no aquí llega al cliente como
    // `undefined` —falsy, botón escondido, nadie se entera—, y una que existe
    // aquí y no en la web es una promesa que el navegador no cumple.
    assert.deepEqual(
      enElPaquete,
      enLaWeb,
      'La matriz del paquete y `permisosDe()` de la web ya no cubren las mismas ' +
        'capacidades. Una de las dos se quedó atrás.',
    );
  });

  for (const rol of ROLES_USUARIO) {
    it(`${rol}: la web y el servidor conceden exactamente lo mismo`, () => {
      const web = permisosDe(rol) as unknown as Record<string, boolean>;
      const servidor = capacidadesDe(rol);

      const divergentes = CAPACIDADES.filter((c) => servidor[c] !== web[c]).map(
        (c) => `${c}: servidor=${servidor[c]} web=${web[c]}`,
      );

      assert.deepEqual(
        divergentes,
        [],
        `Divergen para ${rol}:\n  ${divergentes.join('\n  ')}\n\n` +
          'Uno de los dos cambió sin el otro. Arregla el que esté mal; no relajes ' +
          'esta prueba.',
      );
    });
  }

  it('las tres banderas de audiencia también coinciden', () => {
    for (const rol of ROLES_USUARIO) {
      const web = permisosDe(rol);
      assert.deepEqual(
        banderasDe(rol),
        { esTutor: web.esTutor, esStaff: web.esStaff, esSuperAdmin: web.esSuperAdmin },
        `Las banderas de ${rol} no coinciden con las de la web`,
      );
    }
  });

  it('las etiquetas de rol son las mismas en los dos sitios', () => {
    // No es cosmético: la ficha del menú del teléfono va a pintar
    // `rolEtiqueta` tal cual, y si aquí dijera «Tutor» y en la web «Familia»,
    // el mismo usuario se llamaría de dos formas según el aparato.
    for (const rol of ROLES_USUARIO) {
      assert.equal(rolLegible(rol), permisosDe(rol) && ETIQUETA_ROL[rol], `Etiqueta de ${rol}`);
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   2. Los destinos: el menú de la web y el que sirve el endpoint
   ══════════════════════════════════════════════════════════════════════════ */

describe('contrato con la web — destinos', () => {
  it('el menú de la web y el catálogo del paquete son el mismo, en el mismo orden', () => {
    assert.deepEqual(
      DESTINOS_NAVEGACION.map((d) => d.ruta),
      DESTINOS_WEB.map((d) => d.href),
      'Alguien añadió, quitó o movió una entrada del menú en un solo sitio.',
    );
  });

  it('cada destino lleva la misma etiqueta, el mismo grupo y la misma prioridad', () => {
    const diferencias: string[] = [];
    for (const [i, web] of DESTINOS_WEB.entries()) {
      const paquete = DESTINOS_NAVEGACION[i];
      if (paquete.etiqueta !== web.etiqueta) {
        diferencias.push(
          `${web.href} etiqueta: paquete=«${paquete.etiqueta}» web=«${web.etiqueta}»`,
        );
      }
      if (paquete.grupo !== web.grupo) {
        diferencias.push(`${web.href} grupo: paquete=${paquete.grupo} web=${web.grupo}`);
      }
      if (paquete.prioridad !== web.prioridad) {
        // La prioridad decide qué cabe en la barra inferior del teléfono. Si
        // se separan, el móvil y el navegador destacan cosas distintas.
        diferencias.push(
          `${web.href} prioridad: paquete=${paquete.prioridad} web=${web.prioridad}`,
        );
      }
    }
    assert.deepEqual(diferencias, [], `Destinos divergentes:\n  ${diferencias.join('\n  ')}`);
  });

  // El endpoint no conoce los niveles del colegio; la web sí (`ofertaLibre` de /auth/yo) y quita lo de
  // universidad en un colegio solo K-12. Sin el dato (contrato de arriba) se ve igual que en el servidor.
  it('colegio solo K-12: la web no enseña Oferta, Planes de estudio ni Citas', () => {
    const universidad = ['/oferta', '/planes-estudio', '/citas-inscripcion'];
    for (const rol of ['DIRECTOR', 'CONTROL_ESCOLAR'] as RolUsuario[]) {
      const base = permisosDe(rol) as unknown as Record<string, unknown>;
      const k12 = segunOfertaLibre(base as never, false) as unknown as Record<string, unknown>;
      const conUni = segunOfertaLibre(base as never, true) as unknown as Record<string, unknown>;
      const ve = (p: Record<string, unknown>) => DESTINOS_WEB.filter((d) => d.ve(p)).map((d) => d.href);
      assert.deepEqual(ve(k12).filter((h) => universidad.includes(h)), [], `${rol} en K-12`);
      assert.ok(ve(conUni).includes('/planes-estudio'), `${rol} con universidad ve Planes de estudio`);
    }
  });

  for (const rol of ROLES_USUARIO) {
    it(`${rol}: ve los mismos destinos en la web que los que le sirve el endpoint`, () => {
      const permisos = permisosDe(rol) as unknown as Record<string, unknown>;
      const enLaWeb = DESTINOS_WEB.filter((d) => d.ve(permisos)).map((d) => d.href);
      const enElServidor = destinosDe(rol).map((d) => d.ruta);

      assert.deepEqual(
        enElServidor,
        enLaWeb,
        `El menú de ${rol} no es el mismo.\n  web:      ${enLaWeb.join(', ')}\n` +
          `  servidor: ${enElServidor.join(', ')}`,
      );
    });
  }

  for (const rol of ROLES_USUARIO) {
    it(`${rol}: los destacados de la barra inferior son los mismos`, () => {
      const permisos = permisosDe(rol) as unknown as Record<string, unknown>;
      // Misma función que `navegacion.tsx`: la web le pasa lo que ELLA ve (por
      // claves) y el servidor lo que le sirve. Si las dos listas de destinos se
      // separan, esto sale distinto.
      const claveDeRuta = new Map(DESTINOS_NAVEGACION.map((d) => [d.ruta, d.clave]));
      const clavesWeb = DESTINOS_WEB.filter((d) => d.ve(permisos)).map(
        (d) => claveDeRuta.get(d.href) ?? `¿${d.href}?`,
      );
      const enLaWeb = destacadosDe(rol, clavesWeb);

      const enElServidor = resolverNavegacion(quien(rol)).destacados;

      assert.deepEqual(enElServidor, enLaWeb, `Los destacados de ${rol} no coinciden`);
    });
  }

});

/* ══════════════════════════════════════════════════════════════════════════
   3. Nadie con sesión válida se queda sin ningún sitio a donde ir

   El primero de los dos incidentes de NEXARA: un rol entero se quedó sin
   ningún panel. La pantalla se montaba vacía —«no hay paneles disponibles
   para tu cuenta»— y la única salida era cerrar sesión.
   ══════════════════════════════════════════════════════════════════════════ */

function quien(rol: RolUsuario) {
  return {
    id: 'u1',
    email: 'alguien@colegio.mx',
    nombre: 'Alguien',
    rol,
    tenantId: rol === 'SUPER_ADMIN' ? null : 't1',
    tutorId: rol === 'TUTOR' ? 'tut1' : null,
  };
}

describe('nadie sale con cero destinos', () => {
  for (const rol of ROLES_USUARIO) {
    it(`${rol} tiene al menos un sitio a donde ir`, () => {
      const nav = resolverNavegacion(quien(rol));
      assert.ok(nav.destinos.length > 0, `${rol} se quedó sin destinos: pantalla muerta`);
      assert.ok(nav.grupos.length > 0, `${rol} se quedó sin grupos`);
    });

    it(`${rol}: el destino de entrada existe entre sus destinos`, () => {
      const nav = resolverNavegacion(quien(rol));
      // Si `inicio` apuntara a algo que no está en la lista, el cliente
      // arrancaría en una pantalla que su propio menú no ofrece.
      assert.ok(
        nav.destinos.some((d) => d.clave === nav.inicio),
        `El inicio de ${rol} («${nav.inicio}») no está entre sus destinos`,
      );
    });
  }

  it('el tutor entra por su familia; el personal, por el panel', () => {
    assert.equal(resolverNavegacion(quien('TUTOR')).inicio, 'mi-familia');
    // CUENTAS-F1 — el alumno entra por sus clases, no por el panel del plantel.
    assert.equal(resolverNavegacion(quien('ALUMNO')).inicio, 'mi-aula');
    for (const rol of ROLES_USUARIO.filter((r) => r !== 'TUTOR' && r !== 'ALUMNO')) {
      assert.equal(resolverNavegacion(quien(rol)).inicio, 'panel', `Inicio de ${rol}`);
    }
  });

  it('los dos destinos base siguen existiendo', () => {
    // `destinosDe` los mete a la fuerza si el filtro devolviera cero. Si
    // alguien borra una de las dos entradas, el respaldo deja de existir y la
    // garantía de arriba se cae en silencio.
    for (const clave of ['panel', 'mi-familia', 'mi-aula']) {
      assert.ok(
        DESTINOS_NAVEGACION.some((d) => d.clave === clave),
        `Falta el destino base «${clave}»`,
      );
    }
  });

  it('un rol que no existe todavía no deja la pantalla muerta', () => {
    // Un token viejo, un rol recién añadido al enum y no a la matriz, un
    // despliegue a medias. Sale con cero capacidades —que es lo prudente— pero
    // con un sitio a donde ir, no con una pantalla vacía sin salida.
    const nav = resolverNavegacion({ ...quien('ADMIN'), rol: 'ROL_DEL_FUTURO' as RolUsuario });
    assert.ok(nav.destinos.length > 0, 'Un rol desconocido se quedó sin destinos');
    assert.deepEqual(
      CAPACIDADES.filter((c) => nav.capacidades[c]),
      [],
      'Un rol desconocido recibió capacidades',
    );
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   4. Los roles se comparan por igualdad exacta, nunca por subcadena

   El segundo incidente de NEXARA: un `contains("rh")` sobre el nombre visible
   dejaba fuera a «Recursos Humanos», el grupo más numeroso de empleados, que
   perdió media aplicación teniendo el permiso.

   Aquí el par peligroso es `ADMIN` ⊂ `SUPER_ADMIN`: cualquier `includes` sobre
   el nombre del rol repartiría permisos por accidente.
   ══════════════════════════════════════════════════════════════════════════ */

describe('igualdad exacta de roles', () => {
  const IMPOSTORES = [
    'ADMINISTRADOR', // contiene 'ADMIN'
    'SUPER_ADMINISTRADOR', // contiene 'SUPER_ADMIN' y 'ADMIN'
    'admin', // solo cambia la caja
    'Admin',
    'ADMIN ', // un espacio de más al pegar de una hoja de cálculo
    ' ADMIN',
    'DOCENTE_SUPLENTE', // contiene 'DOCENTE'
    'EX_TUTOR', // contiene 'TUTOR'
    'TUTORIA',
    'RECEPCIONISTA', // contiene 'RECEPCION'
    'OPERADORA', // contiene 'OPERADOR'
    'DIRECTORA', // contiene 'DIRECTOR'
  ];

  for (const impostor of IMPOSTORES) {
    it(`«${impostor}» no hereda nada de un rol de verdad`, () => {
      const capacidades = capacidadesDe(impostor as RolUsuario);
      const concedidas = CAPACIDADES.filter((c) => capacidades[c]);
      assert.deepEqual(
        concedidas,
        [],
        `«${impostor}» se llevó ${concedidas.join(', ')}. Alguien cambió la ` +
          'comparación exacta por un `includes`, un `startsWith` o un `toLowerCase`.',
      );
    });
  }

  it('sin rol no se concede nada, y `esStaff` tampoco se regala', () => {
    const capacidades = capacidadesDe(undefined);
    assert.deepEqual(
      CAPACIDADES.filter((c) => capacidades[c]),
      [],
    );
    // Sin rol no eres personal del colegio: eres nadie.
    assert.deepEqual(banderasDe(undefined), {
      esTutor: false,
      esStaff: false,
      esSuperAdmin: false,
    });
  });

  it('cada rol recibe exactamente lo que la matriz le concede', () => {
    for (const rol of ROLES_USUARIO) {
      const capacidades = capacidadesDe(rol);
      for (const capacidad of CAPACIDADES) {
        const enLaMatriz = (MATRIZ_CAPACIDADES[capacidad] as readonly string[]).includes(rol);
        const comodin =
          rol === 'SUPER_ADMIN' && !CAPACIDADES_SIN_COMODIN_SUPER_ADMIN.includes(capacidad);
        // Los papeles que actúan como otro rol en su ámbito (misma regla que RolesGuard).
        const porAmbito =
          rolEfectivo(rol, MATRIZ_CAPACIDADES[capacidad], AMBITO_DE_CAPACIDAD[capacidad]) !== null;
        assert.equal(
          capacidades[capacidad],
          enLaMatriz || comodin || porAmbito,
          `${rol}.${capacidad}`,
        );
      }
    }
  });

  it('SUPER_ADMIN pasa todos los guards menos el portal de familia y anular un cobro', () => {
    const superAdmin = capacidadesDe('SUPER_ADMIN');
    // `puedeJustificarAusencia` exige un `tutorId` y un superadministrador no
    // tiene expediente de familia: ofrecerle ese botón sería enseñar una
    // puerta que no abre, que es lo que este archivo viene a evitar.
    assert.equal(superAdmin.puedeJustificarAusencia, false);
    assert.equal(capacidadesDe('TUTOR').puedeJustificarAusencia, true);

    const resto = CAPACIDADES.filter((c) => !CAPACIDADES_SIN_COMODIN_SUPER_ADMIN.includes(c));
    assert.deepEqual(
      resto.filter((c) => !superAdmin[c]),
      [],
      'SUPER_ADMIN perdió una capacidad que el guard sí le deja pasar',
    );
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   5. El TUTOR — el usuario de la app del padre

   Es el rol que va a estrenar el endpoint, y el que peor se lleva con la
   matriz: la lista `/alumnos` no es suya, pero el expediente de sus hijos sí.
   ══════════════════════════════════════════════════════════════════════════ */

describe('el tutor', () => {
  const tutor = capacidadesDe('TUTOR');

  it('no ve el padrón de alumnos pero sí el expediente de sus hijos', () => {
    // `EscuelaController` (la lista) no lo admite; `ExpedienteController` sí,
    // con `@Roles('ADMIN','DIRECTOR','DOCENTE','TUTOR','SUPER_ADMIN')`. Son
    // dos capacidades y no una porque no coinciden por los dos extremos: el
    // TUTOR entra al expediente y no a la lista.
    assert.equal(tutor.puedeVerAlumnos, false);
    assert.equal(tutor.puedeVerExpediente, true);
    assert.equal(capacidadesDe('OPERADOR').puedeVerExpediente, false);
  });

  it('operación es la caseta: puertas, eventos y video; ni padrón, ni familias, ni dinero (Adam, 04-12-2026)', () => {
    const op = capacidadesDe('OPERADOR');
    for (const sí of ['puedeAbrirPuertas', 'puedeVerAcceso', 'puedeVerEventos', 'puedeOperarCaseta', 'puedeVerSaludLectores'] as const) {
      assert.equal(op[sí], true, `operación debería poder ${sí}`);
    }
    for (const no of ['puedeVerAlumnos', 'puedeVerFamilias', 'puedeGestionarFamilias', 'puedeDarAccesoAlPortal', 'puedeBorrarTutor', 'puedeVerCargos', 'puedePagar', 'puedeVerExpediente', 'puedeVerFichaMedica', 'puedeVerBoletas'] as const) {
      assert.equal(op[no], false, `operación no debería poder ${no}`);
    }
  });

  it('el expediente no es un destino de menú, y por eso no basta con la capacidad', () => {
    // `/alumnos/:alumnoId` cuelga de un alumno concreto: no hay entrada de
    // menú que llevar al teléfono. Que `puedeVerExpediente` viaje entre las
    // capacidades es justo lo que permite al cliente pintar el enlace desde la
    // tarjeta del hijo sin saber qué es un rol.
    assert.ok(!DESTINOS_NAVEGACION.some((d) => d.ruta.startsWith('/alumnos/')));
    assert.ok(destinosDe('TUTOR').every((d) => d.ruta !== '/alumnos'));
  });

  it('tiene su portada, su horario, su aula, sus boletas, su cobranza y su privacidad', () => {
    const rutas = destinosDe('TUTOR').map((d) => d.ruta);
    assert.deepEqual(rutas, [
      '/familia',
      // 05-12-2026: mensajes con los maestros de sus hijos y los comunicados de la escuela.
      '/mensajes',
      '/asistencia',
      // 02-12-2026: el horario del grupo de sus hijos (horario.controller.ts recorta por vínculo).
      '/horario',
      '/aula',
      '/calendario',
      '/boletas',
      '/cobranza',
      '/colegiaturas',
      '/privacidad',
    ]);
  });

  it('su identidad llega masticada: etiqueta legible y su expediente de familia', () => {
    const nav = resolverNavegacion(quien('TUTOR'));
    assert.equal(nav.usuario.rolEtiqueta, 'Familia');
    assert.equal(nav.usuario.tutorId, 'tut1');
    assert.equal(nav.usuario.esTutor, true);
    assert.equal(nav.usuario.esStaff, false);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   6. La forma de la respuesta — lo que un cliente tonto da por hecho
   ══════════════════════════════════════════════════════════════════════════ */

describe('la respuesta del endpoint', () => {
  it('las capacidades van completas, con su `false` explícito', () => {
    // Como objeto entero y no como lista de concedidas: una clave ausente es
    // un silencio —`undefined` es falsy y el botón se esconde sin que nadie se
    // entere—; un `false` explícito es información.
    for (const rol of ROLES_USUARIO) {
      const capacidades = resolverNavegacion(quien(rol)).capacidades;
      assert.deepEqual(
        Object.keys(capacidades).sort(),
        [...CAPACIDADES].sort(),
        `Claves de ${rol}`,
      );
      for (const c of CAPACIDADES) {
        assert.equal(typeof capacidades[c], 'boolean', `${rol}.${c} no es booleano`);
      }
    }
  });

  it('solo viajan los grupos que hoy tienen algo, en su orden y con su título', () => {
    for (const rol of ROLES_USUARIO) {
      const nav = resolverNavegacion(quien(rol));
      const conDestinos = GRUPOS_NAVEGACION.filter((g) => nav.destinos.some((d) => d.grupo === g));
      assert.deepEqual(
        nav.grupos,
        conDestinos.map((g) => ({ clave: g, etiqueta: ETIQUETA_GRUPO[g] })),
        `Grupos de ${rol}`,
      );
    }
  });

  it('los destinos vienen agrupados: nunca un grupo partido en dos tramos', () => {
    // El cliente pinta la lista de corrido con un subtítulo por grupo. Si un
    // grupo apareciera dos veces, pintaría el subtítulo dos veces.
    for (const rol of ROLES_USUARIO) {
      const grupos = resolverNavegacion(quien(rol)).destinos.map((d) => d.grupo);
      const tramos = grupos.filter((g, i) => g !== grupos[i - 1]);
      assert.deepEqual(tramos, [...new Set(tramos)], `El menú de ${rol} tiene un grupo partido`);
    }
  });

  it('los destacados son pocos, existen y no se repiten', () => {
    for (const rol of ROLES_USUARIO) {
      const nav = resolverNavegacion(quien(rol));
      assert.ok(nav.destacados.length <= MAXIMO_SIN_MAS, `Destacados de ${rol}`);
      // Con más de cinco destinos la barra deja sitio al «Más»: cuatro y no cinco.
      assert.equal(
        nav.destacados.length,
        nav.destinos.length <= MAXIMO_SIN_MAS ? nav.destinos.length : DESTACADOS_EN_BARRA,
        `La barra de ${rol} no tiene el tamaño que le toca`,
      );
      assert.ok(nav.destacados.length > 0, `${rol} sin destacados`);
      assert.deepEqual(
        [...new Set(nav.destacados)],
        nav.destacados,
        `Destacados repetidos (${rol})`,
      );
      for (const clave of nav.destacados) {
        assert.ok(
          nav.destinos.some((d) => d.clave === clave),
          `El destacado «${clave}» de ${rol} no está entre sus destinos`,
        );
      }
    }
  });

  it('la barra de cada quien lleva lo que abre a diario, no lo que se toca al montar el colegio', () => {
    // El defecto que esto fija (capataz `friccion-mas`): administración abría la
    // app y su barra decía Panel, Mi jornada, Caseta y Acceso, y todo lo que usa
    // todo el día —Alumnos, Asistencia, Colegiaturas— estaba bajo «Más».
    const de = (rol: RolUsuario) => resolverNavegacion(quien(rol)).destacados;
    for (const rol of ['ADMIN', 'DIRECTOR', 'RECTOR', 'SUPER_ADMIN'] as const) {
      assert.deepEqual(de(rol), ['panel', 'alumnos', 'asistencia', 'colegiaturas'], rol);
    }
    assert.deepEqual(de('DOCENTE'), ['mi-jornada', 'aula', 'horario', 'conducta']);
    assert.deepEqual(de('TUTOR'), ['mi-familia', 'aula', 'colegiaturas', 'horario']);
    // Recepción vive en la puerta: Caseta primero, y sin padrón.
    assert.equal(de('RECEPCION')[0], 'caseta');
    assert.ok(!de('RECEPCION').includes('alumnos'));
    // El alumno lleva en la barra sus clases, sus notas, su horario y su colegiatura; la boleta, el calendario
    // y el aula (se llega a ella desde «Mis clases») se abren de vez en cuando y van en «Más» (A-03, A-17).
    assert.deepEqual(de('ALUMNO'), ['mi-aula', 'mis-calificaciones', 'horario', 'colegiaturas']);
    // Los que tienen cinco destinos o menos los llevan todos: no necesitan «Más».
    for (const rol of ['CAJA', 'OPERADOR'] as const) {
      const nav = resolverNavegacion(quien(rol));
      assert.equal(nav.destinos.length, nav.destacados.length, `${rol} debería llevar todo en la barra`);
    }
  });

  it('cada perfil de uso nombra destinos que existen y todo papel con «Más» cae en uno', () => {
    const claves = new Set(DESTINOS_NAVEGACION.map((d) => d.clave));
    for (const rol of ROLES_USUARIO) {
      const nav = resolverNavegacion(quien(rol));
      for (const c of nav.destacados) assert.ok(claves.has(c), `«${c}» no es un destino (${rol})`);
      // Con más de cinco destinos la barra empieza por lo del perfil, no por el azar de la prioridad.
      if (nav.destinos.length > MAXIMO_SIN_MAS) {
        assert.notEqual(perfilDeUsoDe(rol), 'general', `${rol} no cae en ningún perfil de uso`);
      }
    }
  });

  it('el icono no viaja: eso obligaría a Kotlin a conocer MUI', () => {
    // La clave viaja, el icono lo pone cada cliente. Mandar el nombre de un
    // icono de MUI sería la misma trampa —la política del cliente escrita en
    // otro lenguaje— un piso más abajo.
    for (const destino of DESTINOS_NAVEGACION) {
      assert.deepEqual(
        Object.keys(destino).sort(),
        ['clave', 'etiqueta', 'grupo', 'prioridad', 'ruta'],
        `El destino «${destino.clave}» lleva campos de más`,
      );
    }
  });

  it('la respuesta es serializable tal cual: nada de funciones coladas', () => {
    // `DESTINOS` guarda predicados. Si `sinPredicado()` dejara de limpiarlos,
    // `JSON.stringify` los tiraría en silencio y el cliente recibiría un
    // destino sin la mitad de sus campos.
    for (const rol of ROLES_USUARIO) {
      const nav = resolverNavegacion(quien(rol));
      assert.deepEqual(JSON.parse(JSON.stringify(nav)), nav, `La navegación de ${rol} no es JSON`);
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   7. Higiene de la propia matriz
   ══════════════════════════════════════════════════════════════════════════ */

describe('higiene de la matriz', () => {
  it('cada capacidad del catálogo tiene su fila, y ninguna fila sobra', () => {
    assert.deepEqual(Object.keys(MATRIZ_CAPACIDADES).sort(), [...CAPACIDADES].sort());
  });

  it('no hay capacidades repetidas en el catálogo', () => {
    assert.deepEqual([...new Set(CAPACIDADES)], [...CAPACIDADES]);
  });

  it('toda fila concede a roles que existen, y sin repetir', () => {
    for (const [capacidad, roles] of Object.entries(MATRIZ_CAPACIDADES)) {
      assert.deepEqual([...new Set(roles)], [...roles], `${capacidad} repite un rol`);
      for (const rol of roles) {
        assert.ok(
          (ROLES_USUARIO as readonly string[]).includes(rol),
          `${capacidad} concede a «${rol}», que no es un rol`,
        );
        // SUPER_ADMIN entra por comodín; escribirlo aquí haría creer que
        // quitarlo de la lista se lo quita, y no es verdad.
        assert.notEqual(rol, 'SUPER_ADMIN', `${capacidad} escribe SUPER_ADMIN; sobra`);
      }
    }
  });

  it('ninguna capacidad se queda sin nadie que la tenga', () => {
    // Una fila vacía es una pantalla que nadie puede abrir: o falta un rol o
    // sobra la capacidad. Las dos cosas hay que mirarlas a mano.
    // `puedeOperarPlataforma` es del operador de la plataforma: solo SUPER_ADMIN, por comodín, a propósito.
    // La guía de estilo también (04-12-2026): es de quien construye la plataforma, no de la escuela.
    const SOLO_PLATAFORMA: readonly Capacidad[] = ['puedeOperarPlataforma', 'puedeVerGuiaDeEstilo'];
    const huerfanas = CAPACIDADES.filter(
      (c) => MATRIZ_CAPACIDADES[c].length === 0 && !SOLO_PLATAFORMA.includes(c),
    ) as readonly Capacidad[];
    assert.deepEqual(huerfanas, [], `Capacidades que no tiene nadie: ${huerfanas.join(', ')}`);
  });

  it('las claves de destino son únicas y las rutas también', () => {
    const claves = DESTINOS_NAVEGACION.map((d) => d.clave);
    const rutas = DESTINOS_NAVEGACION.map((d) => d.ruta);
    assert.deepEqual([...new Set(claves)], claves, 'Hay una clave de destino repetida');
    assert.deepEqual([...new Set(rutas)], rutas, 'Hay una ruta de destino repetida');
  });

  it('todo destino cae en un grupo conocido y con etiqueta', () => {
    for (const d of DESTINOS_NAVEGACION) {
      assert.ok(GRUPOS_NAVEGACION.includes(d.grupo), `Grupo desconocido en «${d.clave}»`);
      assert.ok(ETIQUETA_GRUPO[d.grupo], `El grupo ${d.grupo} no tiene título`);
      assert.ok(d.etiqueta.length > 0, `El destino «${d.clave}» no tiene etiqueta`);
      assert.ok(d.ruta.startsWith('/'), `La ruta de «${d.clave}» no es un camino`);
    }
  });

  it('todos los roles del enum tienen etiqueta en pantalla', () => {
    for (const rol of ROLES_USUARIO) {
      assert.ok(ETIQUETA_ROL[rol], `${rol} no tiene etiqueta`);
      assert.notEqual(ETIQUETA_ROL[rol], rol, `${rol} se pinta como constante de enum`);
    }
  });
});

describe('papeles que actúan como otro rol en su ámbito', () => {
  const tiene = (rol: RolUsuario, ...caps: Capacidad[]) =>
    caps.filter((c) => !capacidadesDe(rol)[c]);
  const noTiene = (rol: RolUsuario, ...caps: Capacidad[]) =>
    caps.filter((c) => capacidadesDe(rol)[c]);

  it('rectoría ve y decide exactamente como dirección', () => {
    assert.deepEqual(capacidadesDe('RECTOR'), capacidadesDe('DIRECTOR'));
  });

  it('prefectura: disciplina y la puerta, nada del aula ni del dinero', () => {
    assert.deepEqual(
      tiene(
        'PREFECTO',
        'puedeAbrirPuertas',
        'puedeOperarCaseta',
        'puedeVerAsistencia',
        'puedeVerJustificantes',
        'puedeVerInasistencia',
        'puedeAtenderAlertasPuerta',
        'puedeVerAlumnos',
      ),
      [],
    );
    assert.deepEqual(
      noTiene(
        'PREFECTO',
        'puedeConfigurarPuertas',
        'puedeVerAula',
        'puedeCobrar',
        'puedeCobrarColegiaturas',
        'puedeGestionarAlumnos',
        'puedeGestionarUsuarios',
      ),
      [],
    );
  });

  it('caja: cobra en ventanilla, no condona, no da becas ni configura', () => {
    assert.deepEqual(
      tiene(
        'CAJA',
        'puedeCobrarColegiaturas',
        'puedeVerCargos',
        'puedeVerAlumnos',
        'puedeVerFamilias',
      ),
      [],
    );
    assert.deepEqual(
      noTiene(
        'CAJA',
        'puedeCondonar',
        'puedeAdministrarColegiaturas',
        'puedeCobrar',
        'puedeVerAula',
        'puedeVerExpediente',
      ),
      [],
    );
  });

  it('orientación: lee al alumno, no lo da de alta ni califica', () => {
    assert.deepEqual(
      tiene(
        'ORIENTADOR',
        'puedeVerExpediente',
        'puedeVerBoletas',
        'puedeVerJustificantes',
        'puedeVerAsistencia',
      ),
      [],
    );
    assert.deepEqual(
      noTiene(
        'ORIENTADOR',
        'puedeGestionarAlumnos',
        'puedeCapturarCalificaciones',
        'puedePublicarBoletas',
        'puedeCobrar',
      ),
      [],
    );
  });

  it('control escolar: inscripciones, familias y boletas; no da clase ni cobra', () => {
    assert.deepEqual(
      tiene(
        'CONTROL_ESCOLAR',
        'puedeGestionarAlumnos',
        'puedeGestionarFamilias',
        'puedePublicarBoletas',
        'puedeListarCiclos',
        'puedeGestionarProgramas',
      ),
      [],
    );
    assert.deepEqual(
      noTiene(
        'CONTROL_ESCOLAR',
        'puedeDarClase',
        'puedeCobrar',
        'puedeAbrirPuertas',
        'puedeBorrarTutor',
      ),
      [],
    );
  });

  it('dirección académica: todo lo académico, sin dinero, puertas ni usuarios', () => {
    assert.deepEqual(
      tiene(
        'DIRECTOR_ACADEMICO',
        'puedeDarClase',
        'puedeCrearCursos',
        'puedeCapturarCalificaciones',
        'puedePublicarBoletas',
        'puedeGestionarAlumnos',
        'puedeVerJustificantes',
      ),
      [],
    );
    assert.deepEqual(
      noTiene(
        'DIRECTOR_ACADEMICO',
        'puedeCobrar',
        'puedeCondonar',
        'puedeAbrirPuertas',
        'puedeConfigurarPuertas',
        'puedeGestionarUsuarios',
        'puedeConfigurarJornada',
      ),
      [],
    );
  });

  it('una ruta sin ámbito no admite equivalencias (falla cerrado)', () => {
    assert.equal(rolEfectivo('RECTOR', ['DIRECTOR'], undefined), null);
    assert.equal(rolEfectivo('RECTOR', ['DIRECTOR'], ['gobierno']), 'DIRECTOR');
    assert.equal(rolEfectivo('CAJA', ['DIRECTOR'], ['dinero']), null);
    assert.equal(rolEfectivo('CAJA', ['DIRECTOR'], ['caja']), 'DIRECTOR');
    assert.equal(rolEfectivo('PREFECTO', ['ADMIN', 'OPERADOR'], ['acceso']), 'OPERADOR');
  });

  it('cada papel nuevo tiene por lo menos un destino en el menú', () => {
    for (const rol of [
      'PREFECTO',
      'ORIENTADOR',
      'CONTROL_ESCOLAR',
      'CAJA',
      'RECTOR',
      'DIRECTOR_ACADEMICO',
    ] as RolUsuario[]) {
      const destinos = destinosDe(rol).filter((d) => d.clave !== 'panel');
      assert.ok(destinos.length > 0, `${rol} se queda sin pantallas`);
    }
  });
});

describe('consola de la plataforma', () => {
  it('solo el operador (SUPER_ADMIN) la ve; ni rectoría ni administración', () => {
    assert.equal(capacidadesDe('SUPER_ADMIN').puedeOperarPlataforma, true);
    for (const rol of ['ADMIN', 'DIRECTOR', 'RECTOR', 'DIRECTOR_ACADEMICO'] as RolUsuario[]) {
      assert.equal(capacidadesDe(rol).puedeOperarPlataforma, false, rol);
    }
  });
});


/* ══════════════════════════════════════════════════════════════════════════
   Decisión de Adam, 05-12-2026 (b): caja ve teléfono y correo del tutor;
   prefectura solo el teléfono; ninguna de las dos ve el estado facial.
   ══════════════════════════════════════════════════════════════════════════ */

describe('(b) contactos de tutores y estado biométrico, por papel', () => {
  const triple = (rol: RolUsuario) => {
    const c = capacidadesDe(rol);
    return [c.puedeVerCorreoDeTutores, c.puedeVerTelefonoDeTutores, c.puedeVerEstadoBiometrico];
  };

  it('caja: teléfono y correo del tutor, sin estado facial', () => {
    assert.deepEqual(triple('CAJA'), [true, true, false]);
  });

  it('prefectura: solo el teléfono; ni correo ni estado facial', () => {
    assert.deepEqual(triple('PREFECTO'), [false, true, false]);
  });

  it('quien atiende familias o el acceso sigue igual: ve contactos y estado facial', () => {
    for (const rol of ['ADMIN', 'DIRECTOR', 'RECEPCION', 'CONTROL_ESCOLAR', 'ORIENTADOR', 'RECTOR', 'DIRECTOR_ACADEMICO'] as const) {
      assert.deepEqual(triple(rol), [true, true, true], rol);
    }
  });

  it('el maestro y la caseta ven el estado facial (lo usan en clase y en la puerta) pero no los contactos', () => {
    assert.deepEqual(triple('DOCENTE'), [false, false, true]);
    assert.deepEqual(triple('OPERADOR'), [false, false, true]);
  });

  it('la familia y el alumno no ven ni contactos de tutores ni estado de otros', () => {
    assert.deepEqual(triple('TUTOR'), [false, false, false]);
    assert.deepEqual(triple('ALUMNO'), [false, false, false]);
  });

  it('SUPER_ADMIN lo ve todo por comodín', () => {
    assert.deepEqual(triple('SUPER_ADMIN'), [true, true, true]);
  });

  it('la pantalla de Acceso (padrón de rostros) no se ofrece a prefectura', () => {
    const destinos = (rol: RolUsuario) => destinosDe(rol).map((d) => d.clave);
    assert.equal(destinos('PREFECTO').includes('acceso'), false);
    assert.equal(destinos('ADMIN').includes('acceso'), true);
    assert.equal(destinos('OPERADOR').includes('acceso'), false); // sin padrón: ya era así
  });
});

/* ══════════════════════════════════════════════════════════════════════════
   Decisión de Adam, 05-12-2026 (e): un justificante vale solo cuando
   prefectura o control escolar lo aprueba.
   ══════════════════════════════════════════════════════════════════════════ */

describe('anular un cobro de caja: solo administración (Adam, 05-12-2026)', () => {
  const anula = (rol: RolUsuario) => capacidadesDe(rol).puedeAnularCobros;

  it('administración sí; el soporte de la plataforma (SUPER_ADMIN) no, ni con una sesión de soporte', () => {
    assert.equal(anula('ADMIN'), true);
    // Sin el comodín de siempre: el dinero del colegio lo responde su administración.
    assert.equal(anula('SUPER_ADMIN'), false);
    assert.ok(CAPACIDADES_SIN_COMODIN_SUPER_ADMIN.includes('puedeAnularCobros'));
    // Y no pierde lo demás de dinero: ve cobranza y cobra como siempre (solo se le quita anular).
    assert.equal(capacidadesDe('SUPER_ADMIN').puedeCobrarColegiaturas, true);
  });

  it('la caja, dirección, rectoría y los demás papeles no, ni «como» dirección dentro de su ámbito', () => {
    for (const rol of [
      'CAJA',
      'DIRECTOR',
      'RECTOR',
      'DIRECTOR_ACADEMICO',
      'CONTROL_ESCOLAR',
      'PREFECTO',
      'ORIENTADOR',
      'RECEPCION',
      'OPERADOR',
      'DOCENTE',
      'TUTOR',
      'ALUMNO',
    ] as const) {
      assert.equal(anula(rol), false, rol);
    }
  });

  it('la matriz lista a un solo rol, y la caja sigue pudiendo cobrar (no es lo mismo cobrar que anular)', () => {
    assert.deepEqual([...MATRIZ_CAPACIDADES.puedeAnularCobros], ['ADMIN']);
    assert.equal(capacidadesDe('CAJA').puedeCobrarColegiaturas, true);
  });
});

describe('(e) quién aprueba un justificante', () => {
  const aprueba = (rol: RolUsuario) => capacidadesDe(rol).puedeAprobarJustificantes;

  it('solo prefectura y control escolar (y el comodín de SUPER_ADMIN)', () => {
    for (const rol of ['PREFECTO', 'CONTROL_ESCOLAR', 'SUPER_ADMIN'] as const) {
      assert.equal(aprueba(rol), true, rol);
    }
  });

  it('administración, dirección y los demás papeles no aprueban', () => {
    for (const rol of [
      'ADMIN',
      'DIRECTOR',
      'RECTOR',
      'DIRECTOR_ACADEMICO',
      'ORIENTADOR',
      'CAJA',
      'RECEPCION',
      'OPERADOR',
      'DOCENTE',
      'TUTOR',
      'ALUMNO',
    ] as const) {
      assert.equal(aprueba(rol), false, rol);
    }
  });

  it('control escolar ve la ventanilla de justificantes para poder aprobar lo que llega', () => {
    assert.equal(capacidadesDe('CONTROL_ESCOLAR').puedeVerJustificantes, true);
    assert.equal(capacidadesDe('PREFECTO').puedeVerJustificantes, true);
    assert.equal(destinosDe('CONTROL_ESCOLAR').some((d) => d.clave === 'justificantes'), true);
  });
});

describe('A-03 y A-17 — el alumno ve lo suyo', () => {
  it('la boleta propia la ve el alumno de cualquier nivel (decisión del 05-12-2026 19:59 UTC); un nivel que no se conoce, no', () => {
    for (const nivel of ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD']) {
      assert.equal(alumnoVeSuBoleta(nivel), true, nivel);
    }
    for (const nivel of [null, undefined, '', 'KINDER', 'primaria']) {
      assert.equal(alumnoVeSuBoleta(nivel), false, String(nivel));
    }
  });

  it('el rol ALUMNO tiene la capacidad de ver boletas, pero NO las que no se publicaron', () => {
    assert.equal(capacidadesDe('ALUMNO').puedeVerBoletas, true);
    assert.equal(capacidadesDe('ALUMNO').puedeVerBoletasNoPublicadas, false);
  });

  it('«Boletas» vuelve al menú del alumno en todos los niveles, y no se ofrece a quien no se sabe de qué nivel es', () => {
    const alumno = permisosDe('ALUMNO');
    assert.equal(alumno.puedeVerBoletas, true, 'la matriz sí se la da');
    for (const nivel of ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD']) {
      assert.equal(permisosDeAlumnoPorNivel(alumno, nivel).puedeVerBoletas, true, nivel);
    }
    for (const nivel of [null, undefined]) {
      assert.equal(permisosDeAlumnoPorNivel(alumno, nivel).puedeVerBoletas, false, String(nivel));
    }
    // Lo demás de su nivel no cambió: solo el universitario paga lo suyo.
    assert.equal(permisosDeAlumnoPorNivel(alumno, 'PRIMARIA').puedePagarColegiaturas, false);
    assert.equal(permisosDeAlumnoPorNivel(alumno, 'UNIVERSIDAD').puedePagarColegiaturas, true);
    // Y a la familia no se le toca nada.
    const tutor = permisosDe('TUTOR');
    assert.deepEqual(permisosDeAlumnoPorNivel(tutor, 'PRIMARIA'), tutor);
  });

  it('«Mis calificaciones» es del alumno y de nadie más', () => {
    for (const rol of ROLES_USUARIO) {
      const tiene = destinosDe(rol).some((d) => d.clave === 'mis-calificaciones');
      assert.equal(tiene, rol === 'ALUMNO', rol);
    }
    const d = destinosDe('ALUMNO').find((x) => x.clave === 'mis-calificaciones');
    assert.equal(d?.ruta, '/mi-aula/calificaciones');
  });
});
