/**
 * Comunicados y mensajes: quién manda a qué, quién conversa con quién y quién revisa.
 *
 * Decisión de Adam por tarjeta, 05-12-2026 19:59 UTC. La tabla por los 14 roles está escrita a mano, no derivada
 * de la matriz: si alguien abre un papel de más, la prueba se lo cobra.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AMBITO_DE_CAPACIDAD,
  CAPACIDADES_SIN_COMODIN_SUPER_ADMIN,
  MATRIZ_CAPACIDADES,
  capacidadesDe,
  destinosDe,
  rolEfectivo,
} from './acceso';
import { alcanceDeDireccion, type AlcanceDireccion } from './alcance-direccion';
import {
  claveDeDia,
  conteoDeTotales,
  contarAcuses,
  conversacionEnAlcance,
  ETIQUETA_NIVEL,
  esAdjuntoDeComunicado,
  estadoDeAcuse,
  etiquetaDeDestino,
  extractoDe,
  mandaComunicados,
  mensajeVisibleParaLado,
  puedeMandarComunicadoA,
  puedenConversar,
  revisaConversacionesReportadas,
  tiposDeDestinoQuePuede,
  type DestinoDeComunicado,
  type PermisosDeEnvio,
} from './comunicados';
import { ROLES_USUARIO, type RolUsuario } from './enums';

const TODO: AlcanceDireccion = { tipo: 'TODO' };
const SIN_ASIGNAR: AlcanceDireccion = { tipo: 'SIN_ASIGNAR' };
const PRIMARIA: AlcanceDireccion = { tipo: 'RECORTADO', niveles: ['PRIMARIA'], programaIds: [] };
const ISC: AlcanceDireccion = { tipo: 'RECORTADO', niveles: [], programaIds: ['prog-isc'] };

const PLANTEL: DestinoDeComunicado = { tipo: 'PLANTEL' };
const NIVEL_PRIMARIA: DestinoDeComunicado = { tipo: 'NIVEL', nivel: 'PRIMARIA' };
const NIVEL_SECUNDARIA: DestinoDeComunicado = { tipo: 'NIVEL', nivel: 'SECUNDARIA' };
const NIVEL_UNIVERSIDAD: DestinoDeComunicado = { tipo: 'NIVEL', nivel: 'UNIVERSIDAD' };
const PROGRAMA_ISC: DestinoDeComunicado = { tipo: 'PROGRAMA', programaId: 'prog-isc' };
const PROGRAMA_DERECHO: DestinoDeComunicado = { tipo: 'PROGRAMA', programaId: 'prog-derecho' };
const GRUPO_PRIM: DestinoDeComunicado = { tipo: 'GRUPO', grupoId: 'g-prim', nivel: 'PRIMARIA' };
const GRUPO_SEC: DestinoDeComunicado = { tipo: 'GRUPO', grupoId: 'g-sec', nivel: 'SECUNDARIA' };
const GRUPO_ISC: DestinoDeComunicado = {
  tipo: 'GRUPO',
  grupoId: 'g-isc',
  nivel: 'UNIVERSIDAD',
  programaId: 'prog-isc',
};
const CURSO_SEC: DestinoDeComunicado = {
  tipo: 'CURSO',
  cursoId: 'c-sec',
  grupoId: 'g-sec',
  nivel: 'SECUNDARIA',
};

const sinMaestro = (alcance: AlcanceDireccion): PermisosDeEnvio => ({
  alcance,
  grupoIdsQueAtiende: [],
  cursoIdsQueAtiende: [],
});
const MAESTRO: PermisosDeEnvio = {
  alcance: TODO,
  grupoIdsQueAtiende: ['g-prim'],
  cursoIdsQueAtiende: ['c-prim'],
};

const todosLosDestinos = [
  PLANTEL,
  NIVEL_PRIMARIA,
  NIVEL_SECUNDARIA,
  NIVEL_UNIVERSIDAD,
  PROGRAMA_ISC,
  PROGRAMA_DERECHO,
  GRUPO_PRIM,
  GRUPO_SEC,
  GRUPO_ISC,
  CURSO_SEC,
];

describe('quién manda comunicados: la tabla por los 14 roles', () => {
  // Mandan: ADMIN, DIRECTOR, DOCENTE (y RECTOR «como» DIRECTOR). Nadie más (ante la duda, no).
  const MANDAN: readonly RolUsuario[] = ['ADMIN', 'DIRECTOR', 'DOCENTE', 'RECTOR'];

  for (const rol of ROLES_USUARIO) {
    const esperado = MANDAN.includes(rol);
    it(`${rol}: ${esperado ? 'manda' : 'no manda'}`, () => {
      assert.equal(capacidadesDe(rol).puedeEnviarComunicados, esperado);
      // El papel «como» dirección se prueba con el rol real puesto, como lo deja RolesGuard.
      const quien = rol === 'RECTOR' ? { rol: 'DIRECTOR' as const, rolReal: 'RECTOR' as const } : { rol };
      assert.equal(mandaComunicados(quien), esperado);
    });
  }

  it('SUPER_ADMIN no manda aunque RolesGuard lo deje pasar: el soporte no es del colegio', () => {
    assert.equal(capacidadesDe('SUPER_ADMIN').puedeEnviarComunicados, false);
    assert.equal(mandaComunicados({ rol: 'SUPER_ADMIN' }), false);
    for (const c of [
      'puedeEnviarComunicados',
      'puedeVerComunicados',
      'puedeMensajearFamilias',
      'puedeMensajearDocentes',
      'puedeRevisarConversacionReportada',
    ] as const) {
      assert.ok(CAPACIDADES_SIN_COMODIN_SUPER_ADMIN.includes(c), `${c} debe quedar fuera del comodín`);
      assert.equal(capacidadesDe('SUPER_ADMIN')[c], false);
    }
  });

  it('caja, prefectura y recepción no mandan, ni siquiera dentro de sus ámbitos', () => {
    for (const rol of ['CAJA', 'PREFECTO', 'RECEPCION', 'OPERADOR', 'ORIENTADOR', 'CONTROL_ESCOLAR', 'DIRECTOR_ACADEMICO'] as const) {
      const c = capacidadesDe(rol);
      assert.equal(c.puedeEnviarComunicados, false, rol);
      assert.equal(c.puedeMensajearFamilias, false, rol);
      assert.equal(c.puedeRevisarConversacionReportada, false, rol);
      assert.equal(
        rolEfectivo(rol, MATRIZ_CAPACIDADES.puedeEnviarComunicados, AMBITO_DE_CAPACIDAD.puedeEnviarComunicados),
        null,
        `${rol} no debe entrar «como» otro por el ámbito de comunicación`,
      );
    }
  });

  it('solo rectoría entra «como» dirección al ámbito de comunicación', () => {
    const ambito = AMBITO_DE_CAPACIDAD.puedeEnviarComunicados;
    assert.deepEqual(ambito, ['comunicacion']);
    const entran = ROLES_USUARIO.filter(
      (r) => !MATRIZ_CAPACIDADES.puedeEnviarComunicados.includes(r) &&
        rolEfectivo(r, MATRIZ_CAPACIDADES.puedeEnviarComunicados, ambito) !== null,
    );
    assert.deepEqual(entran, ['RECTOR']);
  });

  it('las familias y los alumnos reciben; la familia conversa con los maestros; el maestro con las familias', () => {
    assert.deepEqual(
      ROLES_USUARIO.filter((r) => capacidadesDe(r).puedeVerComunicados),
      ['TUTOR', 'ALUMNO'],
    );
    assert.deepEqual(
      ROLES_USUARIO.filter((r) => capacidadesDe(r).puedeMensajearDocentes),
      ['TUTOR'],
    );
    assert.deepEqual(
      ROLES_USUARIO.filter((r) => capacidadesDe(r).puedeMensajearFamilias),
      ['DOCENTE'],
    );
  });

  it('administración, la dirección y la rectoría revisan conversaciones reportadas (ADMIN: decisión de Adam, 06-12-2026)', () => {
    assert.deepEqual(
      ROLES_USUARIO.filter((r) => capacidadesDe(r).puedeRevisarConversacionReportada),
      ['ADMIN', 'DIRECTOR', 'RECTOR'],
    );
    assert.equal(revisaConversacionesReportadas({ rol: 'ADMIN' }), true);
    assert.equal(revisaConversacionesReportadas({ rol: 'DIRECTOR' }), true);
    assert.equal(revisaConversacionesReportadas({ rol: 'DIRECTOR', rolReal: 'RECTOR' }), true);
    assert.equal(revisaConversacionesReportadas({ rol: 'DIRECTOR', rolReal: 'DIRECTOR_ACADEMICO' }), false);
    assert.equal(revisaConversacionesReportadas({ rol: 'SUPER_ADMIN' }), false);
  });
});

describe('a qué destinos puede mandar cada cargo', () => {
  it('administración y rectoría: a todos', () => {
    for (const quien of [{ rol: 'ADMIN' as const }, { rol: 'DIRECTOR' as const, rolReal: 'RECTOR' as const }]) {
      for (const d of todosLosDestinos) {
        assert.equal(puedeMandarComunicadoA(quien, sinMaestro(TODO), d).permitido, true, `${quien.rol} → ${d.tipo}`);
      }
      assert.deepEqual(tiposDeDestinoQuePuede(quien, { alcance: TODO }), [
        'PLANTEL',
        'NIVEL',
        'PROGRAMA',
        'GRUPO',
        'CURSO',
      ]);
    }
  });

  it('una dirección de primaria: el plantel entero, su nivel y sus grupos; nunca otro nivel', () => {
    const dir = { rol: 'DIRECTOR' as const };
    const p = sinMaestro(PRIMARIA);
    assert.equal(puedeMandarComunicadoA(dir, p, NIVEL_PRIMARIA).permitido, true);
    assert.equal(puedeMandarComunicadoA(dir, p, GRUPO_PRIM).permitido, true);
    // El plantel entero: decisión de Adam, 06-12-2026 («la dirección puede mandar a todo el plantel»).
    assert.equal(puedeMandarComunicadoA(dir, p, PLANTEL).permitido, true);
    assert.equal(puedeMandarComunicadoA(dir, p, NIVEL_SECUNDARIA).permitido, false);
    assert.equal(puedeMandarComunicadoA(dir, p, GRUPO_SEC).permitido, false);
    assert.equal(puedeMandarComunicadoA(dir, p, CURSO_SEC).permitido, false);
    assert.equal(puedeMandarComunicadoA(dir, p, PROGRAMA_ISC).permitido, false);
    assert.deepEqual(tiposDeDestinoQuePuede(dir, p), ['PLANTEL', 'NIVEL', 'GRUPO', 'CURSO']);
  });

  it('una dirección de carrera: el plantel entero, su carrera y sus grupos; no toda la universidad', () => {
    const dir = { rol: 'DIRECTOR' as const };
    const p = sinMaestro(ISC);
    assert.equal(puedeMandarComunicadoA(dir, p, PROGRAMA_ISC).permitido, true);
    assert.equal(puedeMandarComunicadoA(dir, p, GRUPO_ISC).permitido, true);
    assert.equal(puedeMandarComunicadoA(dir, p, NIVEL_UNIVERSIDAD).permitido, false);
    assert.equal(puedeMandarComunicadoA(dir, p, PROGRAMA_DERECHO).permitido, false);
    assert.equal(puedeMandarComunicadoA(dir, p, PLANTEL).permitido, true);
    assert.deepEqual(tiposDeDestinoQuePuede(dir, p), ['PLANTEL', 'PROGRAMA', 'GRUPO', 'CURSO']);
  });

  it('una dirección sin nivel ni carrera falla cerrado: no manda a nadie', () => {
    const dir = { rol: 'DIRECTOR' as const };
    const p = sinMaestro(SIN_ASIGNAR);
    for (const d of todosLosDestinos) {
      const v = puedeMandarComunicadoA(dir, p, d);
      assert.equal(v.permitido, false, d.tipo);
      assert.match((v as { motivo: string }).motivo, /nivel o carrera/);
    }
    assert.deepEqual(tiposDeDestinoQuePuede(dir, p), []);
  });

  it('el alcance sale de las asignaciones con la misma función que el resto del producto', () => {
    const a = alcanceDeDireccion({ rol: 'DIRECTOR' }, [{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA' }]);
    assert.equal(puedeMandarComunicadoA({ rol: 'DIRECTOR' }, sinMaestro(a), NIVEL_PRIMARIA).permitido, true);
    const sin = alcanceDeDireccion({ rol: 'DIRECTOR' }, []);
    assert.equal(puedeMandarComunicadoA({ rol: 'DIRECTOR' }, sinMaestro(sin), NIVEL_PRIMARIA).permitido, false);
  });

  it('un maestro: solo los grupos y cursos que atiende', () => {
    const m = { rol: 'DOCENTE' as const };
    assert.equal(puedeMandarComunicadoA(m, MAESTRO, GRUPO_PRIM).permitido, true);
    assert.equal(puedeMandarComunicadoA(m, MAESTRO, { tipo: 'CURSO', cursoId: 'c-prim', grupoId: 'g-prim' }).permitido, true);
    assert.equal(puedeMandarComunicadoA(m, MAESTRO, GRUPO_SEC).permitido, false);
    assert.equal(puedeMandarComunicadoA(m, MAESTRO, CURSO_SEC).permitido, false);
    for (const d of [PLANTEL, NIVEL_PRIMARIA, PROGRAMA_ISC]) {
      assert.equal(puedeMandarComunicadoA(m, MAESTRO, d).permitido, false, d.tipo);
    }
    assert.deepEqual(tiposDeDestinoQuePuede(m, MAESTRO), ['GRUPO', 'CURSO']);
    // Un maestro sin grupos no manda a nadie.
    assert.equal(puedeMandarComunicadoA(m, sinMaestro(TODO), GRUPO_PRIM).permitido, false);
  });

  it('el id vacío o ausente nunca coincide con la lista del maestro', () => {
    const m = { rol: 'DOCENTE' as const };
    assert.equal(puedeMandarComunicadoA(m, MAESTRO, { tipo: 'GRUPO' }).permitido, false);
    assert.equal(puedeMandarComunicadoA(m, MAESTRO, { tipo: 'CURSO', cursoId: '' }).permitido, false);
  });

  it('cualquier otro cargo, con cualquier destino, no manda', () => {
    for (const rol of ROLES_USUARIO) {
      if (mandaComunicados({ rol })) continue;
      for (const d of todosLosDestinos) {
        assert.equal(puedeMandarComunicadoA({ rol }, MAESTRO, d).permitido, false, `${rol} → ${d.tipo}`);
      }
      assert.deepEqual(tiposDeDestinoQuePuede({ rol }, MAESTRO), []);
    }
  });

  it('un tipo de destino desconocido se rechaza', () => {
    const v = puedeMandarComunicadoA({ rol: 'ADMIN' }, sinMaestro(TODO), { tipo: 'TODOS' as never });
    assert.equal(v.permitido, false);
  });
});

describe('acuses: leído, enterado y sin leer', () => {
  it('enterado gana a leído y leído a sin leer', () => {
    assert.equal(estadoDeAcuse({}), 'SIN_LEER');
    assert.equal(estadoDeAcuse({ leidoEn: '2026-12-05T10:00:00Z' }), 'LEIDO');
    assert.equal(estadoDeAcuse({ leidoEn: '2026-12-05T10:00:00Z', enteradoEn: '2026-12-05T11:00:00Z' }), 'ENTERADO');
    // Confirmar es leer, aunque la hora de lectura falte.
    assert.equal(estadoDeAcuse({ enteradoEn: '2026-12-05T11:00:00Z' }), 'ENTERADO');
  });

  it('los conteos cuadran: sin leer + leídos = total y los enterados están entre los leídos', () => {
    const acuses = [
      {},
      {},
      { leidoEn: '2026-12-05T10:00:00Z' },
      { leidoEn: '2026-12-05T10:00:00Z', enteradoEn: '2026-12-05T11:00:00Z' },
      { enteradoEn: '2026-12-05T11:00:00Z' },
    ];
    const c = contarAcuses(acuses, true);
    assert.deepEqual(c, { total: 5, sinLeer: 2, leidos: 3, enterados: 2, pendientesDeConfirmar: 3 });
    assert.equal(c.sinLeer + c.leidos, c.total);
    // Sin pedir confirmación no hay nadie «pendiente de confirmar».
    assert.equal(contarAcuses(acuses, false).pendientesDeConfirmar, 0);
    assert.deepEqual(contarAcuses([], true), { total: 0, sinLeer: 0, leidos: 0, enterados: 0, pendientesDeConfirmar: 0 });
  });
});

describe('adjuntos: PDF o imagen', () => {
  it('acepta PDF e imágenes y rechaza el resto', () => {
    for (const t of ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'IMAGE/HEIC']) {
      assert.equal(esAdjuntoDeComunicado(t), true, t);
    }
    for (const t of [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'audio/mpeg',
      'video/mp4',
      'text/html',
      'application/zip',
      '',
    ]) {
      assert.equal(esAdjuntoDeComunicado(t), false, t);
    }
  });
});

describe('mensajes directos: con quién puede hablar un maestro', () => {
  it('solo con la familia que tiene un alumno en un grupo que atiende', () => {
    assert.equal(puedenConversar(['g-prim'], [{ grupoId: 'g-prim' }]), true);
    assert.equal(puedenConversar(['g-prim'], [{ grupoId: 'g-sec' }, { grupoId: 'g-prim' }]), true);
    assert.equal(puedenConversar(['g-prim'], [{ grupoId: 'g-sec' }]), false);
    assert.equal(puedenConversar([], [{ grupoId: 'g-prim' }]), false);
    assert.equal(puedenConversar(['g-prim'], []), false);
    // Un alumno sin grupo no cuenta.
    assert.equal(puedenConversar(['g-prim'], [{ grupoId: null }, {}]), false);
  });
});

describe('quién ve una conversación reportada', () => {
  const familia = [{ nivel: 'PRIMARIA', grupoId: 'g-prim' }];
  const maestro = [{ nivel: 'SECUNDARIA', grupoId: 'g-sec' }];
  const datos = { alumnosDeLaFamilia: familia, gruposDelMaestro: maestro };

  it('la rectoría ve todas; la dirección solo las de su recorte; sin asignación, ninguna', () => {
    const rectoria = { rol: 'DIRECTOR' as const, rolReal: 'RECTOR' as const };
    assert.equal(conversacionEnAlcance(rectoria, TODO, datos), true);
    const dir = { rol: 'DIRECTOR' as const };
    assert.equal(conversacionEnAlcance(dir, PRIMARIA, datos), true); // un hijo en su nivel
    assert.equal(
      conversacionEnAlcance(dir, { tipo: 'RECORTADO', niveles: ['SECUNDARIA'], programaIds: [] }, datos),
      true, // el maestro da en su nivel
    );
    assert.equal(
      conversacionEnAlcance(dir, { tipo: 'RECORTADO', niveles: ['PREPARATORIA'], programaIds: [] }, datos),
      false,
    );
    assert.equal(conversacionEnAlcance(dir, SIN_ASIGNAR, datos), false);
  });

  it('administración ve todas; cualquier otro papel, ninguna', () => {
    assert.equal(conversacionEnAlcance({ rol: 'ADMIN' }, TODO, datos), true);
    for (const rol of ROLES_USUARIO) {
      if (rol === 'ADMIN' || rol === 'DIRECTOR' || rol === 'RECTOR') continue;
      assert.equal(conversacionEnAlcance({ rol }, TODO, datos), false, rol);
    }
  });
});

describe('ocultar no borra: cada lado ve lo suyo', () => {
  const m = { creadoEn: '2026-12-05T10:00:00Z', ocultoDocenteEn: null, ocultoTutorEn: null };

  it('un mensaje ocultado por un lado lo ve el otro', () => {
    assert.equal(mensajeVisibleParaLado('DOCENTE', { ...m, ocultoDocenteEn: '2026-12-05T12:00:00Z' }), false);
    assert.equal(mensajeVisibleParaLado('TUTOR', { ...m, ocultoDocenteEn: '2026-12-05T12:00:00Z' }), true);
    assert.equal(mensajeVisibleParaLado('TUTOR', { ...m, ocultoTutorEn: '2026-12-05T12:00:00Z' }), false);
  });

  it('ocultar la conversación esconde lo anterior y deja ver lo nuevo', () => {
    const hasta = '2026-12-05T11:00:00Z';
    assert.equal(mensajeVisibleParaLado('DOCENTE', m, hasta), false);
    assert.equal(mensajeVisibleParaLado('DOCENTE', { ...m, creadoEn: '2026-12-05T11:00:01Z' }, hasta), true);
    assert.equal(mensajeVisibleParaLado('DOCENTE', m, null), true);
  });
});

describe('texto de la bandeja', () => {
  it('el extracto cabe en una línea y no corta a media palabra con puntos suspensivos sueltos', () => {
    assert.equal(extractoDe('  Hola\n\n  mundo  '), 'Hola mundo');
    const largo = 'a'.repeat(300);
    const e = extractoDe(largo, 90);
    assert.equal(e.length, 90);
    assert.ok(e.endsWith('…'));
    assert.equal(extractoDe(''), '');
  });

  it('el día se agrupa en hora de México, no en UTC', () => {
    // 02:30 UTC del 6 de diciembre es la noche del 5 en México.
    assert.equal(claveDeDia('2026-12-06T02:30:00Z'), '2026-12-05');
    assert.equal(claveDeDia('2026-12-06T07:00:00Z'), '2026-12-06');
  });
});

describe('el menú', () => {
  it('Mensajes lo ven quienes mandan, reciben o conversan; el soporte, la caja y la puerta no', () => {
    const ve = (rol: RolUsuario) => destinosDe(rol).some((d) => d.clave === 'mensajes');
    for (const rol of ['ADMIN', 'DIRECTOR', 'RECTOR', 'DOCENTE', 'TUTOR', 'ALUMNO'] as const) {
      assert.equal(ve(rol), true, rol);
    }
    for (const rol of ['SUPER_ADMIN', 'CAJA', 'PREFECTO', 'RECEPCION', 'OPERADOR', 'ORIENTADOR', 'CONTROL_ESCOLAR', 'DIRECTOR_ACADEMICO'] as const) {
      assert.equal(ve(rol), false, rol);
    }
  });

  it('«Conversaciones reportadas» para administración, la dirección y la rectoría', () => {
    const ve = (rol: RolUsuario) => destinosDe(rol).some((d) => d.clave === 'conversaciones-reportadas');
    assert.deepEqual(ROLES_USUARIO.filter(ve), ['ADMIN', 'DIRECTOR', 'RECTOR']);
  });
});

describe('conteos desde totales y etiquetas de destino', () => {
  it('los totales de la base dan lo mismo que contar fila por fila', () => {
    const acuses = [{}, {}, { leidoEn: 'x' }, { leidoEn: 'x', enteradoEn: 'y' }, { enteradoEn: 'y' }];
    for (const pide of [true, false]) {
      assert.deepEqual(conteoDeTotales({ total: 5, leidos: 3, enterados: 2 }, pide), contarAcuses(acuses, pide));
    }
  });

  it('unos totales torcidos no rompen la invariante (enterados ⊆ leídos ⊆ total, nada negativo)', () => {
    assert.deepEqual(conteoDeTotales({ total: 3, leidos: 9, enterados: 7 }, true), {
      total: 3,
      sinLeer: 0,
      leidos: 3,
      enterados: 3,
      pendientesDeConfirmar: 0,
    });
    assert.deepEqual(conteoDeTotales({ total: -1, leidos: -1, enterados: -1 }, true), {
      total: 0,
      sinLeer: 0,
      leidos: 0,
      enterados: 0,
      pendientesDeConfirmar: 0,
    });
  });

  it('cada destino se lee como una frase corta y un dato que falta no rompe la lista', () => {
    assert.equal(etiquetaDeDestino({ tipo: 'PLANTEL' }), 'Todo el plantel');
    assert.equal(etiquetaDeDestino({ tipo: 'NIVEL', nivel: 'PRIMARIA' }), 'Primaria');
    assert.equal(etiquetaDeDestino({ tipo: 'NIVEL', nivel: 'LUNA' }), 'Un nivel');
    assert.equal(etiquetaDeDestino({ tipo: 'PROGRAMA', programaNombre: 'Sistemas' }), 'Carrera Sistemas');
    assert.equal(etiquetaDeDestino({ tipo: 'GRUPO', grupoNombre: '3.º A' }), 'Grupo 3.º A');
    assert.equal(etiquetaDeDestino({ tipo: 'CURSO', cursoNombre: 'Matemáticas', grupoNombre: '3.º A' }), 'Matemáticas · 3.º A');
    assert.equal(etiquetaDeDestino({ tipo: 'CURSO' }), 'Un curso');
    assert.equal(Object.keys(ETIQUETA_NIVEL).length, 5);
  });
});
