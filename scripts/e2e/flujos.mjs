#!/usr/bin/env node
/**
 * Pruebas de punta a punta contra la API REAL y una base REAL (no simulaciones).
 *
 * Recorre los flujos por papel tal como los vive el colegio y falla en cuanto
 * algo no se comporta como dice el producto. Pensado para correr contra una
 * base desechable sembrada con `prisma db seed` (ver docs/PRUEBAS-E2E.md).
 *
 *   E2E_API=http://127.0.0.1:3477/api E2E_PASSWORD=... node scripts/e2e/flujos.mjs
 *
 * No toca nada fuera de la base de pruebas: no manda correos (proveedor
 * `bitacora`), no cobra (PAGOS_SIMULACION) y no habla con Hikvision.
 */
import { randomBytes } from 'node:crypto';

const API = process.env.E2E_API ?? 'http://127.0.0.1:3477/api';
const PASS = process.env.E2E_PASSWORD;
const ADMIN = process.env.E2E_ADMIN ?? 'admin@e2e.test';
if (!PASS) {
  console.error('Falta E2E_PASSWORD (la contraseña de las cuentas demo de la semilla).');
  process.exit(2);
}

const fallas = [];
let pasos = 0;
const marca = randomBytes(3).toString('hex');

function ok(cond, que, detalle) {
  pasos++;
  if (cond) {
    console.log(`  ✓ ${que}`);
  } else {
    console.log(`  ✗ ${que}${detalle !== undefined ? ` — ${typeof detalle === 'string' ? detalle : JSON.stringify(detalle).slice(0, 400)}` : ''}`);
    fallas.push(que);
  }
}

async function pedir(token, metodo, ruta, cuerpo, extra = {}) {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  let body;
  if (cuerpo instanceof FormData) body = cuerpo;
  else if (cuerpo !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(cuerpo);
  }
  const r = await fetch(`${API}${ruta}`, { method: metodo, headers, body, ...extra });
  const tipo = r.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await r.json().catch(() => null) : await r.arrayBuffer();
  return { status: r.status, datos };
}

async function entrar(email) {
  const r = await pedir(null, 'POST', '/auth/login', { email, password: PASS });
  if (r.status >= 300) throw new Error(`No entra ${email}: ${r.status} ${JSON.stringify(r.datos)}`);
  return { token: r.datos.accessToken, usuario: r.datos.usuario };
}

function seccion(t) {
  console.log(`\n── ${t}`);
}

const hoy = new Date();
const enDias = (d) => new Date(hoy.getTime() + d * 86_400_000).toISOString();
const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

async function main() {
  console.log(`API ${API} · marca ${marca}`);
  const admin = await entrar(ADMIN);
  const T = admin.usuario.tenantId;
  const tutor = await entrar('tutor@acceso-escuelas.mx');
  const docente = await entrar('docente@acceso-escuelas.mx');
  const recepcion = await entrar('recepcion@acceso-escuelas.mx');

  /* ── 1. La familia autoriza la cuenta del alumno y dirección se la da ── */
  seccion('Cuenta del alumno');
  const hijos = await pedir(tutor.token, 'GET', `/tenants/${T}/familia/hijos`);
  ok(hijos.status === 200 && hijos.datos.length > 0, 'el tutor ve a sus hijos', hijos.status);
  const hijo = hijos.datos[0];
  const cons = await pedir(tutor.token, 'POST', `/tenants/${T}/familia/consentimientos`, {
    alumnoId: hijo.id,
    proposito: 'CUENTA_ALUMNO',
    medio: 'PORTAL_TUTOR',
  });
  ok(cons.status < 300 || cons.status === 409, 'el tutor autoriza la cuenta propia del alumno', cons);
  const correoAlumno = `alumno.${marca}@e2e.test`;
  let cuenta = await pedir(admin.token, 'POST', `/tenants/${T}/alumnos/${hijo.id}/cuenta`, {
    email: correoAlumno,
    password: PASS,
  });
  if (cuenta.status === 409) {
    // Ya tenía cuenta de una corrida anterior: se cierra y se reabre con este correo.
    await pedir(admin.token, 'DELETE', `/tenants/${T}/alumnos/${hijo.id}/cuenta`);
    cuenta = await pedir(admin.token, 'POST', `/tenants/${T}/alumnos/${hijo.id}/cuenta`, {
      email: correoAlumno,
      password: PASS,
    });
  }
  ok(cuenta.status < 300, 'dirección le da cuenta al alumno', cuenta);
  const alumno = await entrar(correoAlumno);
  ok(alumno.usuario.rol === 'ALUMNO', 'el alumno entra con su propia cuenta');

  /* ── 2. El maestro deja una tarea con un solo intento ── */
  seccion('Tarea, entrega y devolución');
  const mis = await pedir(docente.token, 'GET', `/tenants/${T}/docentes/mis-cursos`);
  ok(mis.status === 200, 'el maestro ve sus cursos', mis.status);
  let curso = (mis.datos?.cursos ?? []).find((c) => c.grupoId === hijo.grupo?.id);
  if (!curso) {
    // Dirección abre una materia en el grupo del alumno y se la asigna al maestro.
    const nuevo = await pedir(admin.token, 'POST', `/tenants/${T}/cursos`, {
      grupoId: hijo.grupo?.id,
      nombre: `Matemáticas E2E ${marca}`,
      docenteUsuarioId: docente.usuario.id,
    });
    ok(nuevo.status < 300, 'dirección abre una materia en el grupo y la asigna al maestro', nuevo);
    const mis2 = await pedir(docente.token, 'GET', `/tenants/${T}/docentes/mis-cursos`);
    curso = (mis2.datos?.cursos ?? []).find((c) => c.id === nuevo.datos?.id);
  }
  ok(Boolean(curso), 'el maestro ve la materia del grupo del alumno en sus cursos', { grupo: hijo.grupo?.id });
  if (!curso) return;
  const tarea = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/tareas`, {
    titulo: `E2E entrega ${marca}`,
    descripcion: 'Prueba de punta a punta',
    venceEn: enDias(3),
  });
  ok(tarea.status < 300, 'el maestro crea la tarea', tarea);
  const tareaId = tarea.datos.id;
  const reglas = await pedir(docente.token, 'PATCH', `/tenants/${T}/tareas/${tareaId}/reglas`, {
    tipoEntrega: 'AMBOS',
    intentosMax: 1,
  });
  ok(reglas.status < 300, 'el maestro deja un solo intento', reglas);

  // Una tarea programada no se ve antes de abrir (el «disponible desde» de Blackboard y Canvas).
  const futura = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/tareas`, {
    titulo: `E2E examen programado ${marca}`,
    descripcion: 'Enunciado que nadie debe ver antes de tiempo',
    venceEn: enDias(6),
  });
  await pedir(docente.token, 'PATCH', `/tenants/${T}/tareas/${futura.datos.id}/reglas`, { abreEn: enDias(5) });
  const vistaAlumno = await pedir(alumno.token, 'GET', `/tenants/${T}/cursos/${curso.id}`);
  const vistaDocente = await pedir(docente.token, 'GET', `/tenants/${T}/cursos/${curso.id}`);
  const idsDe = (r) => (r.datos?.tareas ?? []).map((t) => t.id);
  ok(vistaAlumno.status === 200 && !idsDe(vistaAlumno).includes(futura.datos.id) && idsDe(vistaAlumno).includes(tareaId),
    'el alumno no ve la tarea que aún no abre (sí la abierta)', idsDe(vistaAlumno));
  ok(idsDe(vistaDocente).includes(futura.datos.id), 'el maestro sí ve su tarea programada');
  const listaAlumno = await pedir(alumno.token, 'GET', `/tenants/${T}/cursos`);
  const enLista = (listaAlumno.datos ?? []).flatMap((c) => c.tareas ?? []);
  ok(!enLista.some((t) => t.id === futura.datos.id) && enLista.every((t) => t._count?.entregas === undefined),
    'en la lista de cursos tampoco, ni el conteo de entregas del grupo', enLista.map((t) => t._count));

  let sigue = await pedir(alumno.token, 'GET', `/tenants/${T}/mi-aula/lo-que-sigue`);
  const todo = (s) => [...(s.vencidas ?? []), ...(s.hoy ?? []), ...(s.pronto ?? []), ...(s.sinFecha ?? [])];
  let item = todo(sigue.datos).find((i) => i.tareaId === tareaId);
  ok(item?.seAcepta === true && item?.restantes === 0, 'al alumno le aparece la tarea, con su único intento', item);

  const fd = new FormData();
  fd.append('archivos', new Blob([PDF], { type: 'application/pdf' }), 'mi tarea.pdf');
  fd.append('texto', 'Aquí va mi respuesta');
  const envio = await pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tareaId}/intentos`, fd);
  ok(envio.status < 300 && typeof envio.datos?.recibo === 'string', 'el alumno entrega archivo y texto y recibe recibo', envio);

  const bandeja = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tareaId}/entregas`);
  const fila = bandeja.datos?.filas?.find((f) => f.alumnoId === hijo.id);
  ok(fila?.conIntentos === true && fila?.entrego === true, 'en la bandeja del maestro la fila dice que entregó por la plataforma', fila);

  const lista = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tareaId}/intentos?alumnoId=${hijo.id}`);
  const intento1 = lista.datos?.intentos?.[0];
  ok(intento1?.archivos?.length === 1, 'el maestro ve el intento con su archivo', lista);
  if (intento1?.archivos?.[0]) {
    const desc = await pedir(docente.token, 'GET', `/tenants/${T}/archivos-entrega/${intento1.archivos[0].id}`);
    ok(desc.status === 200 && Buffer.from(desc.datos).equals(PDF), 'el maestro descarga exactamente el archivo que subió el alumno', desc.status);
    const ajeno = await pedir(recepcion.token, 'GET', `/tenants/${T}/archivos-entrega/${intento1.archivos[0].id}`);
    ok(ajeno.status === 403, 'recepción NO puede descargar el archivo del alumno', ajeno.status);
  }

  const sinMotivo = await pedir(docente.token, 'PATCH', `/tenants/${T}/intentos/${intento1.id}`, { devolver: true });
  ok(sinMotivo.status === 400, 'devolver sin decir qué corregir se rechaza', sinMotivo.status);
  const dev = await pedir(docente.token, 'PATCH', `/tenants/${T}/intentos/${intento1.id}`, {
    devolver: true,
    observacion: 'Falta la conclusión',
  });
  ok(dev.datos?.estado === 'DEVUELTO', 'el maestro la devuelve para corregir', dev);
  const corr = await pedir(docente.token, 'PATCH', `/tenants/${T}/intentos/${intento1.id}`, {
    observacion: 'Falta la conclusión.',
  });
  ok(corr.datos?.estado === 'DEVUELTO', 'corregir el texto de la devolución no la deshace', corr.datos?.estado);

  sigue = await pedir(alumno.token, 'GET', `/tenants/${T}/mi-aula/lo-que-sigue`);
  item = todo(sigue.datos).find((i) => i.tareaId === tareaId);
  ok(item?.devuelta === true && item?.seAcepta === true, 'el alumno la ve devuelta y puede corregirla (aunque era un solo intento)', item);
  ok(item?.observacion === 'Falta la conclusión.', 'el alumno ve qué le pidió corregir', item?.observacion);

  const fd2 = new FormData();
  fd2.append('texto', 'Corregida con conclusión');
  const envio2 = await pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tareaId}/intentos`, fd2);
  ok(envio2.status < 300 && envio2.datos?.numero === 2, 'el alumno manda la corrección como intento 2', envio2);
  const fd3 = new FormData();
  fd3.append('texto', 'otra más');
  const envio3 = await pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tareaId}/intentos`, fd3);
  ok(envio3.status === 403, 'un tercer envío se rechaza: ya no le quedan intentos', envio3.status);

  const lista2 = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tareaId}/intentos?alumnoId=${hijo.id}`);
  const intento2 = lista2.datos?.intentos?.find((i) => i.numero === 2);
  const cal = await pedir(docente.token, 'PATCH', `/tenants/${T}/intentos/${intento2.id}`, { calificacion: 90 });
  ok(cal.datos?.calificacion === 90, 'el maestro califica la corrección con 90', cal);
  const bandeja2 = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tareaId}/entregas`);
  ok(bandeja2.datos?.filas?.find((f) => f.alumnoId === hijo.id)?.calificacion === 90, 'la nota que cuenta es la de la corrección', bandeja2.datos?.filas?.find((f) => f.alumnoId === hijo.id));

  const libro = await pedir(docente.token, 'GET', `/tenants/${T}/cursos/${curso.id}/libro`);
  const celda = libro.datos?.alumnos?.find((a) => a.alumnoId === hijo.id)?.celdas?.find((c) => c.tareaId === tareaId);
  ok(libro.status === 200, 'el libro de calificaciones abre', libro.status);
  if (libro.datos?.tareas?.some((t) => t.id === tareaId)) {
    ok(celda?.estado === 'CALIFICADA' && celda?.valor === 90, 'en el libro la celda dice 90 calificada', celda);
  }

  const espia = await pedir(alumno.token, 'GET', `/tenants/${T}/tareas/${tareaId}/entregas`);
  ok(espia.status === 403, 'el alumno NO ve la bandeja del grupo (notas de sus compañeros)', espia.status);

  /* ── 3. Cuestionario que se califica solo ── */
  seccion('Cuestionario');
  const tq = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/tareas`, {
    titulo: `E2E cuestionario ${marca}`,
    descripcion: '',
    venceEn: enDias(2),
  });
  const tqId = tq.datos.id;
  const conf = await pedir(docente.token, 'PUT', `/tenants/${T}/tareas/${tqId}/cuestionario`, {
    minutos: 20,
    mezclar: false,
    mostrarRespuestas: 'AL_ENVIAR',
  });
  ok(conf.status < 300, 'el maestro convierte la tarea en cuestionario', conf);
  const preguntas = [
    { tipo: 'OPCION_MULTIPLE', enunciado: '2x+3=11', puntos: 2, opciones: [{ id: 'a', texto: '3' }, { id: 'b', texto: '4' }], correcta: ['b'], orden: 0 },
    { tipo: 'VERDADERO_FALSO', enunciado: 'Una lineal tiene dos soluciones', puntos: 1, correcta: false, orden: 1 },
    { tipo: 'NUMERICA', enunciado: '5y-4=21', puntos: 2, correcta: { valor: 5, tolerancia: 0 }, orden: 2 },
    { tipo: 'RESPUESTA_CORTA', enunciado: 'Término sin variable', puntos: 1, correcta: ['independiente'], orden: 3 },
  ];
  for (const p of preguntas) {
    const r = await pedir(docente.token, 'POST', `/tenants/${T}/tareas/${tqId}/cuestionario/preguntas`, p);
    ok(r.status < 300, `agrega pregunta ${p.tipo}`, r);
  }
  const abre = await pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tqId}/cuestionario/intentos`);
  ok(abre.status < 300 && abre.datos?.preguntas?.length === 4, 'el alumno abre el cuestionario', abre);
  ok(!JSON.stringify(abre.datos ?? {}).includes('"correcta"'), 'al alumno NO le llegan las respuestas correctas', Object.keys(abre.datos?.preguntas?.[0] ?? {}));
  ok(Boolean(abre.datos?.limiteEn), 'el reloj corre con un límite del servidor', abre.datos?.limiteEn);
  const ids = Object.fromEntries((abre.datos?.preguntas ?? []).map((p) => [p.tipo, p.id]));
  const respuestas = {
    [ids.OPCION_MULTIPLE]: ['b'],
    [ids.VERDADERO_FALSO]: false,
    [ids.NUMERICA]: '5',
    [ids.RESPUESTA_CORTA]: 'Independiente',
  };
  const env = await pedir(alumno.token, 'POST', `/tenants/${T}/cuestionario-intentos/${abre.datos.intentoId}/enviar`, { respuestas });
  ok(env.status < 300 && env.datos?.calificacion === 100, 'todo bien contestado vale 100 (mayúsculas y texto numérico incluidos)', env.datos);
  const otra = await pedir(alumno.token, 'POST', `/tenants/${T}/cuestionario-intentos/${abre.datos.intentoId}/enviar`, { respuestas });
  ok(otra.status === 409, 'mandarlo dos veces no cuenta dos veces', otra.status);
  const editar = await pedir(docente.token, 'POST', `/tenants/${T}/tareas/${tqId}/cuestionario/preguntas`, preguntas[1]);
  ok(editar.status === 409 || editar.status === 400, 'con envíos ya no se pueden cambiar las preguntas', editar.status);

  /* ── 4. Colegiaturas: cargos, estado de cuenta, caja y recibo ── */
  seccion('Colegiaturas');
  const ciclos = await pedir(admin.token, 'GET', `/tenants/${T}/ciclos`);
  const ciclo = (ciclos.datos ?? []).find((c) => c.vigente) ?? ciclos.datos?.[0];
  ok(Boolean(ciclo), 'hay ciclo escolar', ciclos.status);
  const concepto = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/conceptos`, {
    nombre: `Colegiatura E2E ${marca}`,
    tipo: 'COLEGIATURA',
    montoCentavos: 485_000,
  });
  ok(concepto.status < 300, 'dirección da de alta la colegiatura', concepto);
  const mes = `${hoy.getFullYear() + 1}-0${(Number.parseInt(marca.slice(0, 2), 16) % 9) + 1}`;
  const gen = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/cargos/generar`, {
    conceptoId: concepto.datos.id,
    cicloId: ciclo.id,
    grupoId: hijo.grupo?.id,
    periodos: [{ periodo: mes, venceEn: enDias(-2) }],
  });
  ok(gen.status < 300, 'dirección emite los cargos del mes', gen);
  const gen2 = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/cargos/generar`, {
    conceptoId: concepto.datos.id,
    cicloId: ciclo.id,
    grupoId: hijo.grupo?.id,
    periodos: [{ periodo: mes, venceEn: enDias(-2) }],
  });
  const creados2 = gen2.datos?.creados ?? gen2.datos?.count;
  ok(gen2.status < 300 && (creados2 === 0 || creados2 === undefined), 'emitir dos veces el mismo mes no duplica cargos', gen2.datos);

  const edo = await pedir(tutor.token, 'GET', `/tenants/${T}/colegiaturas/estado-de-cuenta`);
  const suyo = edo.datos?.hijos?.find((h) => h.alumnoId === hijo.id);
  const cargo = suyo?.pendientes?.find((p) => p.descripcion.includes(`E2E ${marca}`));
  ok(Boolean(cargo) && cargo.vencido === true, 'la familia ve el cargo, ya vencido', suyo?.pendientes?.map((p) => p.descripcion));
  ok(Number.isInteger(cargo?.totalCentavos), 'los montos llegan en centavos enteros', cargo?.totalCentavos);

  const pagoNoPermitido = await pedir(docente.token, 'POST', `/tenants/${T}/colegiaturas/caja`, { cargoIds: [cargo?.id], medio: 'EFECTIVO' });
  ok(pagoNoPermitido.status === 403, 'el maestro NO puede registrar cobros en caja', pagoNoPermitido.status);
  const caja = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/caja`, {
    cargoIds: [cargo?.id],
    medio: 'EFECTIVO',
    recibidoCentavos: cargo?.totalCentavos,
  });
  ok(caja.status < 300, 'caja cobra el cargo en efectivo', caja);
  const doble = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/caja`, {
    cargoIds: [cargo?.id],
    medio: 'EFECTIVO',
    recibidoCentavos: cargo?.totalCentavos,
  });
  ok(doble.status >= 400 && doble.status < 500, 'cobrar dos veces el mismo cargo se rechaza', doble.status);
  const edo2 = await pedir(tutor.token, 'GET', `/tenants/${T}/colegiaturas/estado-de-cuenta`);
  const suyo2 = edo2.datos?.hijos?.find((h) => h.alumnoId === hijo.id);
  ok(!suyo2?.pendientes?.some((p) => p.id === cargo?.id), 'ya no le aparece como pendiente a la familia', suyo2?.pendientes?.length);
  const pagoId = caja.datos?.pagoId ?? caja.datos?.id ?? caja.datos?.pago?.id;
  if (pagoId) {
    const rec = await pedir(tutor.token, 'GET', `/tenants/${T}/colegiaturas/pagos/${pagoId}/recibo`);
    ok(rec.status === 200 && rec.datos?.totalCentavos === cargo?.totalCentavos, 'la familia baja el recibo con el monto exacto', rec.datos);
  } else {
    ok(false, 'la respuesta de caja trae el id del pago', caja.datos);
  }

  /* ── 5. Pase de lista a mano ── */
  seccion('Pase de lista');
  const roster = await pedir(docente.token, 'GET', `/tenants/${T}/asistencia/roster?grupoId=${curso.grupoId}`);
  ok(roster.status === 200 && roster.datos.length > 0, 'el maestro ve la lista de su grupo', roster.status);
  const fechaHoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(hoy);
  const sinPaso = roster.datos?.[roster.datos.length - 1];
  const m1 = await pedir(docente.token, 'POST', `/tenants/${T}/asistencia/manual`, {
    alumnoIds: [sinPaso.id],
    fecha: fechaHoy,
    sentido: 'ENTRADA',
    motivo: 'Lector apagado E2E',
  });
  ok(m1.status < 300, 'el maestro marca a un alumno presente con motivo', m1);
  const m2 = await pedir(docente.token, 'POST', `/tenants/${T}/asistencia/manual`, {
    alumnoIds: [sinPaso.id],
    fecha: fechaHoy,
    sentido: 'ENTRADA',
    motivo: 'Lector apagado E2E',
  });
  ok(m2.status < 300 && m2.datos?.creados === 0 && m2.datos?.yaTenianPaso?.length === 1, 'marcarlo otra vez no duplica', m2.datos);
  const corto = await pedir(docente.token, 'POST', `/tenants/${T}/asistencia/manual`, { alumnoIds: [sinPaso.id], fecha: fechaHoy, sentido: 'ENTRADA', motivo: 'no' });
  ok(corto.status === 400, 'sin motivo de verdad no se marca', corto.status);

  /* ── 6. Fronteras entre papeles ── */
  seccion('Permisos');
  const casos = [
    [alumno, 'GET', `/tenants/${T}/colegiaturas/cargos`, 'el alumno NO ve los cargos del plantel'],
    [tutor, 'GET', `/tenants/${T}/docentes/mi-bandeja`, 'el tutor NO ve la bandeja del maestro'],
    [recepcion, 'GET', `/tenants/${T}/colegiaturas/reporte`, 'recepción NO ve el reporte de cobranza'],
    [docente, 'GET', `/consola/escuelas`, 'el maestro NO entra a la consola de la plataforma'],
    [admin, 'GET', `/consola/escuelas`, 'la dirección del plantel NO entra a la consola de la plataforma'],
    [alumno, 'GET', `/tenants/${T}/alumnos`, 'el alumno NO ve el padrón'],
  ];
  for (const [quien, metodo, ruta, que] of casos) {
    const r = await pedir(quien.token, metodo, ruta);
    ok(r.status === 403, que, r.status);
  }
  const sinToken = await pedir(null, 'GET', `/tenants/${T}/mi-aula/lo-que-sigue`);
  ok(sinToken.status === 401, 'sin sesión no se entra', sinToken.status);

  /* ── 6b. Dirección con nivel: en Cobranza lee SOLO los adeudos de su recorte (Adam, 05-12-2026) ── */
  seccion('Dirección con nivel: cobranza de lectura recortada');
  // Cargos de todo el plantel (los que emite administración) para tener contra qué comparar.
  const emite = await pedir(admin.token, 'POST', `/tenants/${T}/cobranza/ciclos/${ciclo.id}/emitir`);
  ok(emite.status < 300, 'administración emite los cargos del ciclo', emite.status);
  const todosCargos = (await pedir(admin.token, 'GET', `/tenants/${T}/cobranza/cargos`)).datos ?? [];
  const NIVEL_DIR = 'PRIMARIA';
  const deSuNivel = todosCargos.filter((c) => c.alumno?.nivel === NIVEL_DIR);
  const deOtros = todosCargos.filter((c) => c.alumno?.nivel !== NIVEL_DIR);
  ok(deSuNivel.length > 0 && deOtros.length > 0, `hay cargos de ${NIVEL_DIR} y de otros niveles para comparar`, {
    suyos: deSuNivel.length,
    ajenos: deOtros.length,
  });
  const correoDir = `direccion.${marca}@e2e.test`;
  const altaDir = await pedir(admin.token, 'POST', `/tenants/${T}/usuarios`, {
    email: correoDir,
    nombre: `Dirección ${NIVEL_DIR} E2E`,
    password: PASS,
    rol: 'DIRECTOR',
  });
  ok(altaDir.status < 300, 'administración da de alta una dirección', altaDir);
  const sinNivel = await entrar(correoDir); // aún sin nivel asignado
  const antes = await pedir(sinNivel.token, 'GET', `/tenants/${T}/cobranza/cargos`);
  ok(antes.status === 403, 'una dirección sin nivel ni carrera no lee cargos (403)', antes.status);
  const navAntes = (await pedir(sinNivel.token, 'GET', `/tenants/${T}/me/navegacion`)).datos;
  ok(
    navAntes && !navAntes.destinos.some((d) => ['cobranza', 'colegiaturas'].includes(d.clave)),
    'sin nivel asignado su menú no ofrece Cobranza ni Colegiaturas',
  );
  const alcance = await pedir(admin.token, 'POST', `/tenants/${T}/alcances`, {
    usuarioId: altaDir.datos.id,
    papel: 'COORDINADOR_NIVEL',
    nivel: NIVEL_DIR,
  });
  ok(alcance.status < 300, `administración le asigna ${NIVEL_DIR}`, alcance);
  const dir = await entrar(correoDir);

  const idsSuyos = new Set(deSuNivel.map((c) => c.id));
  const suma = (cargos, f) => cargos.reduce((n, c) => n + (f(c) ? c.montoCentavos : 0), 0);
  const vistos = await pedir(dir.token, 'GET', `/tenants/${T}/cobranza/cargos`);
  ok(vistos.status === 200, 'la dirección con nivel abre la lista de cargos', vistos.status);
  const suLista = Array.isArray(vistos.datos) ? vistos.datos : [];
  ok(suLista.length === deSuNivel.length && suLista.every((c) => idsSuyos.has(c.id)), 've exactamente los cargos de su nivel', {
    ve: suLista.length,
    suyos: deSuNivel.length,
  });
  const crudo = JSON.stringify(vistos.datos);
  const nombresAjenos = [...new Set(deOtros.map((c) => c.alumno?.persona?.nombre).filter(Boolean))].filter(
    (n) => !deSuNivel.some((c) => c.alumno?.persona?.nombre === n),
  );
  ok(nombresAjenos.length > 0 && nombresAjenos.every((n) => !crudo.includes(n)), 'ningún nombre de otro nivel viaja en la respuesta');
  ok(lista.every((c) => (c.intentos ?? []).length === 0), 'no lleva los intentos de pago de la pasarela');
  const pag = (await pedir(dir.token, 'GET', `/tenants/${T}/cobranza/cargos?pagina=1&porPagina=500`)).datos;
  const abiertoSuyo = (c) => c.estado === 'PENDIENTE' || c.estado === 'VENCIDO';
  ok(
    pag?.totales?.cargos === deSuNivel.length &&
      pag.totales.emitidoCentavos === suma(deSuNivel, () => true) &&
      pag.totales.porCobrarCentavos === suma(deSuNivel, abiertoSuyo),
    'los totales y los KPIs se calculan solo sobre su nivel',
    { suyos: pag?.totales, esperado: { cargos: deSuNivel.length, emitido: suma(deSuNivel, () => true) } },
  );
  ok(
    pag?.totales?.emitidoCentavos !== suma(todosCargos, () => true) || deOtros.every((c) => c.montoCentavos === 0),
    'el total del plantel no se le cuela',
  );
  const adminPag = (await pedir(admin.token, 'GET', `/tenants/${T}/cobranza/cargos?pagina=1&porPagina=500`)).datos;
  ok(adminPag?.totales?.cargos === todosCargos.length, 'administración sigue viendo el plantel entero', adminPag?.totales?.cargos);
  const resumenDir = await pedir(dir.token, 'GET', `/tenants/${T}/cobranza/resumen`);
  ok(resumenDir.status === 200 && resumenDir.datos?.total === deSuNivel.length, 'el resumen de cobranza cuenta solo su nivel', resumenDir.datos);
  const apellidoAjeno = (nombresAjenos[0] ?? '').split(' ').slice(-1)[0];
  if (apellidoAjeno) {
    const busca = await pedir(dir.token, 'GET', `/tenants/${T}/cobranza/cargos?q=${encodeURIComponent(apellidoAjeno)}`);
    ok(
      busca.status === 200 && (busca.datos ?? []).every((c) => idsSuyos.has(c.id)),
      'buscar un apellido de otro nivel no saca sus cargos',
      busca.status,
    );
  }

  // Lectura y nada más: cobrar, condonar, emitir, conciliar, comprobantes y colegiaturas dan 403, aun con un cargo suyo.
  const cargoAbierto = deSuNivel.find((c) => abiertoSuyo(c));
  const pagado = deSuNivel.find((c) => c.estado === 'PAGADO');
  const escrituras = [
    ['POST', `/tenants/${T}/cobranza/ciclos/${ciclo.id}/emitir`, undefined, 'no emite cargos'],
    ...(cargoAbierto
      ? [
          ['POST', `/tenants/${T}/cobranza/cargos/${cargoAbierto.id}/condonar`, { motivo: 'prueba de que no condona' }, 'no condona ni un cargo de su nivel'],
          ['POST', `/tenants/${T}/cobranza/cargos/${cargoAbierto.id}/checkout`, { proveedor: 'DEMO', motivo: 'prueba de que no cobra' }, 'no cobra ni un cargo de su nivel'],
        ]
      : []),
    ['POST', `/tenants/${T}/cobranza/conciliar`, undefined, 'no concilia pagos'],
    ...(pagado ? [['GET', `/tenants/${T}/cobranza/cargos/${pagado.id}/comprobante`, undefined, 'no abre comprobantes']] : []),
    ['GET', `/tenants/${T}/colegiaturas/reporte?desde=2026-01-01&hasta=2026-12-31`, undefined, 'no abre el reporte de colegiaturas'],
    ['GET', `/tenants/${T}/colegiaturas/cargos`, undefined, 'no abre los cargos de colegiaturas'],
    ['POST', `/tenants/${T}/colegiaturas/caja`, { cargoIds: [], medio: 'EFECTIVO', recibidoCentavos: 100 }, 'no cobra en caja'],
    ['POST', `/tenants/${T}/avisos/digest-semanal`, undefined, 'no dispara el digest de todo el plantel'],
  ];
  for (const [metodo, ruta, cuerpo, que] of escrituras) {
    const r = await pedir(dir.token, metodo, ruta, cuerpo);
    ok(r.status === 403, `la dirección con nivel ${que} (403)`, r.status);
  }
  const yoDir = (await pedir(dir.token, 'GET', '/auth/yo')).datos;
  ok(yoDir?.direccionAlcance === 'RECORTADO', 'la sesión dice que su alcance es recortado', yoDir?.direccionAlcance);
  const navDir = (await pedir(dir.token, 'GET', `/tenants/${T}/me/navegacion`)).datos;
  ok(
    navDir?.destinos.some((d) => d.clave === 'cobranza') && !navDir.destinos.some((d) => d.clave === 'colegiaturas'),
    'su menú ofrece Cobranza y no Colegiaturas',
  );
  ok(
    navDir?.capacidades.puedeVerCargos === true &&
      ['puedeCobrar', 'puedeCondonar', 'puedePagar', 'puedeAdministrarColegiaturas', 'puedeCobrarColegiaturas'].every(
        (c) => navDir.capacidades[c] === false,
      ),
    'lee cargos pero no cobra, condona ni emite',
  );
  const navAdmin = (await pedir(admin.token, 'GET', `/tenants/${T}/me/navegacion`)).datos;
  ok(
    navAdmin?.destinos.some((d) => d.clave === 'colegiaturas') && navAdmin.capacidades.puedeCondonar === true,
    'administración conserva su menú y sus permisos de dinero',
  );
  console.log(`  (cuenta para el recorrido de pantallas: E2E_DIRECCION=${correoDir})`);

  /* ── 7. Carreras: lo que pasa con dos toques a la vez o mala señal ── */
  seccion('Carreras');
  const tc = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/tareas`, {
    titulo: `E2E carrera ${marca}`,
    descripcion: '',
    venceEn: enDias(3),
  });
  await pedir(docente.token, 'PATCH', `/tenants/${T}/tareas/${tc.datos.id}/reglas`, { tipoEntrega: 'TEXTO', intentosMax: 1 });
  const envios = await Promise.all(
    Array.from({ length: 6 }, (_, i) => {
      const f = new FormData();
      f.append('texto', `toque ${i}`);
      return pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tc.datos.id}/intentos`, f);
    }),
  );
  const buenos = envios.filter((r) => r.status < 300).length;
  ok(buenos === 1, `seis envíos a la vez con un solo intento: entra exactamente uno (entraron ${buenos})`, envios.map((r) => r.status));
  ok(envios.every((r) => r.status < 500), 'ninguno de los envíos simultáneos revienta con 500', envios.map((r) => r.status));

  const gen3 = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/cargos/generar`, {
    conceptoId: concepto.datos.id,
    cicloId: ciclo.id,
    grupoId: hijo.grupo?.id,
    periodos: [{ periodo: `${hoy.getFullYear() + 2}-0${(Number.parseInt(marca.slice(2, 4), 16) % 9) + 1}`, venceEn: enDias(20) }],
  });
  ok(gen3.status < 300, 'se emite otro mes para la carrera de cobro', gen3.status);
  const edo3 = await pedir(tutor.token, 'GET', `/tenants/${T}/colegiaturas/estado-de-cuenta`);
  const otro = edo3.datos?.hijos?.find((h) => h.alumnoId === hijo.id)?.pendientes?.find((p) => !p.vencido && p.descripcion.includes(`E2E ${marca}`));
  if (otro) {
    const cobros = await Promise.all(
      Array.from({ length: 4 }, () =>
        pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/caja`, {
          cargoIds: [otro.id],
          medio: 'EFECTIVO',
          recibidoCentavos: otro.totalCentavos,
        }),
      ),
    );
    const cobrados = cobros.filter((r) => r.status < 300).length;
    ok(cobrados === 1, `cuatro cobros simultáneos del mismo cargo: se cobra exactamente una vez (se cobró ${cobrados})`, cobros.map((r) => r.status));
    ok(cobros.every((r) => r.status < 500), 'ningún cobro simultáneo revienta con 500', cobros.map((r) => r.status));
  } else {
    ok(false, 'aparece el cargo nuevo para la carrera de cobro', edo3.datos);
  }

  const tq2 = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/tareas`, {
    titulo: `E2E carrera cuestionario ${marca}`,
    descripcion: '',
    venceEn: enDias(2),
  });
  await pedir(docente.token, 'PUT', `/tenants/${T}/tareas/${tq2.datos.id}/cuestionario`, { minutos: 10, mezclar: true, mostrarRespuestas: 'NUNCA' });
  await pedir(docente.token, 'POST', `/tenants/${T}/tareas/${tq2.datos.id}/cuestionario/preguntas`, preguntas[1]);
  const aperturas = await Promise.all(
    Array.from({ length: 5 }, () => pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tq2.datos.id}/cuestionario/intentos`)),
  );
  const intentosAbiertos = new Set(aperturas.filter((r) => r.status < 300).map((r) => r.datos?.intentoId));
  ok(intentosAbiertos.size === 1, `cinco aperturas a la vez dan el mismo intento, no cinco relojes (dieron ${intentosAbiertos.size})`, aperturas.map((r) => r.status));
  const id = [...intentosAbiertos][0];
  const cierres = await Promise.all(
    Array.from({ length: 4 }, () =>
      pedir(alumno.token, 'POST', `/tenants/${T}/cuestionario-intentos/${id}/enviar`, { respuestas: {} }),
    ),
  );
  ok(cierres.filter((r) => r.status < 300).length === 1, 'cuatro envíos simultáneos del cuestionario: cuenta uno', cierres.map((r) => r.status));
  ok(cierres.every((r) => r.status < 500), 'ningún envío simultáneo del cuestionario revienta con 500', cierres.map((r) => r.status));

  /* ── 7b. Ficha médica y de emergencia (dato sensible) ── */
  seccion('Ficha médica');
  const rutaFicha = `/tenants/${T}/alumnos/${hijo.id}/ficha-medica`;
  // Punto de partida conocido: sin consentimiento DATOS_SALUD vivo (corridas anteriores lo dejan).
  const consVivos = await pedir(tutor.token, 'GET', `/tenants/${T}/familia/consentimientos?alumnoId=${hijo.id}`);
  for (const c of (consVivos.datos ?? []).filter((c) => c.proposito === 'DATOS_SALUD' && c.estado === 'OTORGADO')) {
    await pedir(tutor.token, 'POST', `/tenants/${T}/familia/consentimientos/${c.id}/revocar`);
  }
  let fichaT = await pedir(tutor.token, 'GET', rutaFicha);
  ok(fichaT.status === 200 && fichaT.datos.puedeEditar === true, 'el tutor abre la ficha de su hijo y puede editarla', fichaT);
  const llena = {
    version: fichaT.datos.version,
    tipoSangre: 'O+',
    alergias: [{ sustancia: `Penicilina ${marca}`, reaccion: 'Ronchas y falta de aire', gravedad: 'GRAVE' }],
    padecimientos: 'Asma leve',
    medicamentos: [{ nombre: 'Salbutamol', dosis: '2 disparos', horario: 'Si hay crisis' }],
    indicaciones: 'Darle su inhalador y llamar a la mamá.',
    contactos: [{ nombre: 'Ana López', parentesco: 'Mamá', telefono: '222 123 4567', puedeRecoger: true }],
    seguroAseguradora: 'GNP',
    seguroPoliza: `POL-${marca}`,
    medicoNombre: 'Dra. Pérez',
    medicoTelefono: '2221112233',
  };
  const guardaT = await pedir(tutor.token, 'PUT', rutaFicha, llena);
  ok(guardaT.status === 200 && guardaT.datos.alerta === true && guardaT.datos.contactos[0]?.telefono === '2221234567',
    'el tutor la guarda; queda la alerta y el teléfono normalizado', guardaT);
  const malaT = await pedir(tutor.token, 'PUT', rutaFicha, { ...llena, version: guardaT.datos?.version, tipoSangre: 'Z+', contactos: [{ nombre: 'X', telefono: '1' }] });
  ok(malaT.status === 400 && (malaT.datos?.errores ?? []).length === 2, 'una ficha mal llenada se rechaza con todos sus errores juntos', malaT);
  const fichaD = await pedir(docente.token, 'GET', rutaFicha);
  ok(fichaD.status === 200 && fichaD.datos.alergias.length === 1 && fichaD.datos.seguroPoliza === null && fichaD.datos.medicoNombre === null && fichaD.datos.actualizadaPor === null,
    'el maestro del grupo ve alergias y contactos, no la póliza, el médico ni quién la capturó', fichaD.datos);
  const guardaD = await pedir(docente.token, 'PUT', rutaFicha, { ...llena, version: guardaT.datos?.version });
  ok(guardaD.status === 403, 'el maestro NO puede cambiarla', guardaD.status);
  const fichaR = await pedir(recepcion.token, 'GET', rutaFicha);
  ok(fichaR.status === 403, 'recepción NO la ve', fichaR.status);
  const fichaA = await pedir(admin.token, 'GET', rutaFicha);
  ok(fichaA.status === 200 && fichaA.datos.seguroPoliza === `POL-${marca}` && fichaA.datos.puedeEditar === false && fichaA.datos.motivoNoEdita === 'SIN_CONSENTIMIENTO_SALUD',
    'dirección la ve completa pero sin la firma «Ficha médica» no la puede editar', fichaA.datos);
  const guardaASin = await pedir(admin.token, 'PUT', rutaFicha, { ...llena, version: fichaA.datos?.version });
  ok(guardaASin.status === 403, 'dirección NO captura datos de salud sin consentimiento', guardaASin.status);
  const firma = await pedir(tutor.token, 'POST', `/tenants/${T}/familia/consentimientos`, { alumnoId: hijo.id, proposito: 'DATOS_SALUD', medio: 'PORTAL_TUTOR' });
  ok(firma.status < 300, 'el tutor autoriza «Ficha médica»', firma);
  const vieja = fichaA.datos?.version;
  const guardaA = await pedir(admin.token, 'PUT', rutaFicha, { ...llena, version: vieja, indicaciones: 'Llamar primero a la mamá.' });
  ok(guardaA.status === 200, 'con la firma, dirección ya la puede capturar', guardaA);
  const pisa = await pedir(tutor.token, 'PUT', rutaFicha, { ...llena, version: vieja });
  ok(pisa.status === 409, 'quien guarda con una versión vieja NO pisa lo que otro guardó (409)', pisa.status);
  const dobles = await Promise.all([1, 2, 3].map(() => pedir(tutor.token, 'PUT', rutaFicha, { ...llena, version: guardaA.datos?.version })));
  ok(dobles.filter((r) => r.status === 200).length === 1 && dobles.every((r) => r.status === 200 || r.status === 409),
    'tres guardados simultáneos con la misma versión: entra uno, los otros reciben 409', dobles.map((r) => r.status));
  const bit = await pedir(admin.token, 'GET', `/bitacora?accion=ficha-medica.guardar`);
  const bitTexto = JSON.stringify(bit.datos ?? '');
  ok(bit.status === 200 && bitTexto.includes('ficha-medica.guardar') && !bitTexto.includes(`Penicilina ${marca}`) && !bitTexto.includes(`POL-${marca}`),
    'la bitácora registra quién la guardó sin copiar ningún dato de salud', bit.status);

  /* ── 7c. Conducta e incidencias ── */
  seccion('Conducta e incidencias');
  const reporte = {
    alumnoId: hijo.id,
    tipo: 'CONDUCTA',
    gravedad: 'MODERADA',
    ocurrioEn: new Date(hoy.getTime() - 60 * 60_000).toISOString(),
    lugar: 'Patio',
    descripcion: `Empujó a un compañero en la fila ${marca}.`,
    medidas: 'Se habló con él en el momento.',
  };
  const malo = await pedir(docente.token, 'POST', `/tenants/${T}/incidencias`, { ...reporte, descripcion: 'mal', ocurrioEn: enDias(2) });
  ok(malo.status === 400 && (malo.datos?.errores ?? []).length === 2, 'un reporte mal llenado se rechaza con sus errores', malo);
  const inc = await pedir(docente.token, 'POST', `/tenants/${T}/incidencias`, reporte);
  ok(inc.status < 300 && inc.datos?.estado === 'ABIERTA', 'el maestro levanta un reporte de un alumno de su grupo', inc);
  const incId = inc.datos?.id;
  const ajenoDoc = await pedir(docente.token, 'POST', `/tenants/${T}/incidencias`, { ...reporte, alumnoId: process.env.E2E_OTRO ? JSON.parse(process.env.E2E_OTRO).alumnoId : 'x' });
  ok(ajenoDoc.status === 404 || ajenoDoc.status === 403, 'el maestro NO reporta a un alumno que no es suyo', ajenoDoc.status);
  const verTutorAntes = await pedir(tutor.token, 'GET', `/tenants/${T}/incidencias/${incId}`);
  const listaTutorAntes = await pedir(tutor.token, 'GET', `/tenants/${T}/incidencias`);
  ok(verTutorAntes.status === 404 && !(listaTutorAntes.datos ?? []).some((x) => x.id === incId),
    'la familia NO ve el reporte mientras la escuela no le avisa', verTutorAntes.status);
  const verRecep = await pedir(recepcion.token, 'GET', `/tenants/${T}/incidencias`);
  ok(verRecep.status === 403, 'recepción NO ve incidencias', verRecep.status);
  const avisarDoc = await pedir(docente.token, 'POST', `/tenants/${T}/incidencias/${incId}/avisar`);
  ok(avisarDoc.status === 403, 'el maestro NO avisa a la familia por su cuenta (lo decide prefectura o dirección)', avisarDoc.status);
  const seg = await pedir(docente.token, 'POST', `/tenants/${T}/incidencias/${incId}/seguimiento`, { texto: 'Hablé con él al día siguiente.' });
  ok(seg.status < 300 && seg.datos?.estado === 'EN_SEGUIMIENTO' && seg.datos?.seguimientos?.length === 1, 'quien lo reportó le da seguimiento', seg);
  const avisos = await Promise.all([1, 2].map(() => pedir(admin.token, 'POST', `/tenants/${T}/incidencias/${incId}/avisar`)));
  ok(avisos.filter((r) => r.status < 300).length === 1 && avisos.some((r) => r.status === 409),
    'dirección avisa a la familia una sola vez aunque pulse dos veces', avisos.map((r) => r.status));
  const notifs = await pedir(tutor.token, 'GET', `/tenants/${T}/familia/notificaciones`);
  const aviso = (notifs.datos ?? []).find((n) => n.tipo === 'CONDUCTA' && n.alumnoId === hijo.id);
  ok(aviso && !String(aviso.cuerpo).includes(marca), 'a la familia le llega el aviso, sin la descripción', aviso);
  const verTutor = await pedir(tutor.token, 'GET', `/tenants/${T}/incidencias/${incId}`);
  ok(verTutor.status === 200 && verTutor.datos.descripcion.includes(marca) && verTutor.datos.seguimientos.length === 0 && verTutor.datos.reportadaPor === null && verTutor.datos.puede.enterado === true,
    'la familia ya lo lee en el portal (sin notas internas ni quién lo reportó) y puede marcar «Enterado»', verTutor.datos);
  const ent = await pedir(tutor.token, 'POST', `/tenants/${T}/incidencias/${incId}/enterado`);
  ok(ent.status < 300 && ent.datos?.enteradoEn, 'la familia marca «Enterado»', ent);
  const cerrarCorto = await pedir(admin.token, 'POST', `/tenants/${T}/incidencias/${incId}/cerrar`, { cierre: 'listo' });
  ok(cerrarCorto.status === 400, 'cerrar exige decir cómo se resolvió', cerrarCorto.status);
  const cerrada = await pedir(admin.token, 'POST', `/tenants/${T}/incidencias/${incId}/cerrar`, { cierre: 'Se acordó con la familia; ofreció disculpas.' });
  ok(cerrada.status < 300 && cerrada.datos?.estado === 'CERRADA', 'dirección la cierra', cerrada);
  const tarde = await pedir(docente.token, 'POST', `/tenants/${T}/incidencias/${incId}/seguimiento`, { texto: 'Otra nota' });
  ok(tarde.status === 409, 'a una incidencia cerrada no se le agregan notas', tarde.status);
  const bitInc = await pedir(admin.token, 'GET', `/bitacora?accion=incidencias.crear`);
  ok(bitInc.status === 200 && JSON.stringify(bitInc.datos).includes('incidencias.crear') && !JSON.stringify(bitInc.datos).includes(marca),
    'la bitácora registra el reporte sin copiar lo que pasó', bitInc.status);

  /* ── 7d. Horario y pase de lista por clase ── */
  seccion('Horario y asistencia por clase');
  const diaClase = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(hoy);
  const diaHoy = ((new Date(`${diaClase}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
  // Hueco de las 6:00 a 6:50: nada de la semilla vive ahí.
  const bloque = { cursoId: curso.id, dia: diaHoy, inicio: '06:00', fin: '06:50', aula: 'A-1' };
  const carreraBloques = await Promise.all([1, 2, 3].map(() => pedir(admin.token, 'POST', `/tenants/${T}/horario`, bloque)));
  const creados = carreraBloques.filter((r) => r.status < 300);
  ok(creados.length === 1 && carreraBloques.filter((r) => r.status === 409).length === 2,
    'tres altas simultáneas del mismo hueco: entra una, las otras chocan (409)', carreraBloques.map((r) => r.status));
  const bloqueId = creados[0]?.datos?.id;
  const encimado = await pedir(admin.token, 'POST', `/tenants/${T}/horario`, { ...bloque, inicio: '06:30', fin: '07:20' });
  ok(encimado.status === 409 && /grupo ya tiene/.test(encimado.datos?.message ?? ''), 'un bloque que se encima en el mismo grupo se rechaza y dice con qué', encimado.datos);
  const pegado = await pedir(admin.token, 'POST', `/tenants/${T}/horario`, { ...bloque, inicio: '06:50', fin: '07:00' });
  ok(pegado.status < 300, 'terminar 6:50 y empezar 6:50 no es choque', pegado.status);
  if (pegado.datos?.id) await pedir(admin.token, 'DELETE', `/tenants/${T}/horario/${pegado.datos.id}`);
  const horDoc = await pedir(docente.token, 'GET', `/tenants/${T}/horario?mio=1`);
  ok((horDoc.datos ?? []).some((b) => b.id === bloqueId), 'el maestro ve la clase en su semana', horDoc.status);
  const horTut = await pedir(tutor.token, 'GET', `/tenants/${T}/horario`);
  ok((horTut.datos ?? []).some((b) => b.id === bloqueId), 'la familia ve el horario del grupo de su hijo', horTut.status);
  const horAlu = await pedir(alumno.token, 'GET', `/tenants/${T}/horario`);
  ok((horAlu.datos ?? []).some((b) => b.id === bloqueId), 'el alumno ve su horario', horAlu.status);
  const horRec = await pedir(recepcion.token, 'GET', `/tenants/${T}/horario`);
  ok(horRec.status === 403, 'recepción NO ve el horario', horRec.status);
  const docCrea = await pedir(docente.token, 'POST', `/tenants/${T}/horario`, { ...bloque, inicio: '05:00', fin: '05:50' });
  ok(docCrea.status === 403, 'el maestro NO arma el horario', docCrea.status);
  const pase0 = await pedir(docente.token, 'GET', `/tenants/${T}/cursos/${curso.id}/pase/${diaClase}`);
  ok(pase0.status === 200 && pase0.datos.enHorario === true && pase0.datos.alumnos.some((a) => a.id === hijo.id),
    'el maestro abre el pase de hoy con la lista de su grupo', pase0.datos?.enHorario);
  const pase1 = await pedir(docente.token, 'PUT', `/tenants/${T}/cursos/${curso.id}/pase/${diaClase}`, { marcas: [{ alumnoId: hijo.id, estado: 'FALTA' }] });
  ok(pase1.status === 200 && pase1.datos.alumnos.find((a) => a.id === hijo.id)?.estado === 'FALTA', 'el maestro marca la falta en su clase', pase1.status);
  const pase2 = await pedir(docente.token, 'PUT', `/tenants/${T}/cursos/${curso.id}/pase/${diaClase}`, { marcas: [{ alumnoId: hijo.id, estado: 'RETARDO' }] });
  ok(pase2.status === 200 && pase2.datos.alumnos.find((a) => a.id === hijo.id)?.estado === 'RETARDO', 'corregir el pase lo cambia, no lo duplica', pase2.status);
  const futuro = await pedir(docente.token, 'PUT', `/tenants/${T}/cursos/${curso.id}/pase/2099-01-01`, { marcas: [{ alumnoId: hijo.id, estado: 'FALTA' }] });
  ok(futuro.status === 400, 'no se pasa lista de un día futuro', futuro.status);
  const viejo = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date(hoy.getTime() - 10 * 86_400_000));
  const tardeDoc = await pedir(docente.token, 'PUT', `/tenants/${T}/cursos/${curso.id}/pase/${viejo}`, { marcas: [{ alumnoId: hijo.id, estado: 'FALTA' }] });
  ok(tardeDoc.status === 400, 'pasados 7 días el maestro ya no corrige (lo hace dirección)', tardeDoc.status);
  if (process.env.E2E_OTRO) {
    const ajenoPase = await pedir(docente.token, 'PUT', `/tenants/${T}/cursos/${curso.id}/pase/${diaClase}`, { marcas: [{ alumnoId: JSON.parse(process.env.E2E_OTRO).alumnoId, estado: 'FALTA' }] });
    ok(ajenoPase.status === 400, 'no se marca a un alumno que no es del grupo', ajenoPase.status);
  }
  const resumen = await pedir(tutor.token, 'GET', `/tenants/${T}/alumnos/${hijo.id}/asistencia-por-materia`);
  ok(resumen.status === 200 && (resumen.datos ?? []).some((m) => m.cursoId === curso.id && m.retardos >= 1),
    'la familia ve retardos y faltas por materia', resumen.datos);
  await pedir(admin.token, 'DELETE', `/tenants/${T}/horario/${bloqueId}`);

  /* ── 7e. Material con archivo y comentarios privados ── */
  seccion('Material con archivo y comentarios privados');
  const ligaMala = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/materiales`, { titulo: 'X', url: 'javascript:alert(1)' });
  ok(ligaMala.status === 400, 'una liga que no es http(s) se rechaza', ligaMala.status);
  const fdM = new FormData();
  fdM.append('titulo', `Guía ${marca}`);
  fdM.append('archivo', new Blob([PDF], { type: 'application/pdf' }), `guia-${marca}.pdf`);
  const mat = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/materiales/archivo`, fdM);
  ok(mat.status < 300 && mat.datos?.archivo?.bytes === PDF.length && !('llave' in (mat.datos ?? {})), 'el maestro sube material con archivo (sin exponer la llave)', mat);
  const fdMal = new FormData();
  fdMal.append('titulo', 'Ejecutable');
  fdMal.append('archivo', new Blob([Buffer.from('MZ\x90\x00 programa')], { type: 'application/octet-stream' }), 'virus.exe');
  const matMal = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/materiales/archivo`, fdMal);
  ok(matMal.status === 422, 'un ejecutable no entra como material', matMal.status);
  const vistaCurso = await pedir(alumno.token, 'GET', `/tenants/${T}/cursos/${curso.id}`);
  const enCurso = (vistaCurso.datos?.materiales ?? []).find((m) => m.id === mat.datos?.id);
  ok(enCurso && enCurso.llave === undefined && enCurso.nombreArchivo, 'el alumno ve el material en su curso, sin llave del almacén', enCurso);
  const bajada = await fetch(`${API}/tenants/${T}/materiales/${mat.datos?.id}/archivo`, { headers: { Authorization: `Bearer ${alumno.token}` } });
  const bytesBajados = Buffer.from(await bajada.arrayBuffer());
  ok(bajada.status === 200 && bytesBajados.equals(PDF), 'el alumno lo descarga idéntico', bajada.status);
  const bajaRecep = await fetch(`${API}/tenants/${T}/materiales/${mat.datos?.id}/archivo`, { headers: { Authorization: `Bearer ${recepcion.token}` } });
  ok(bajaRecep.status === 403 || bajaRecep.status === 404, 'recepción NO lo descarga', bajaRecep.status);
  const priv1 = await pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tareaId}/privados`, { cuerpo: `Maestro, no entendí el punto 3 ${marca}` });
  ok(priv1.status < 300 && priv1.datos?.length >= 1, 'el alumno escribe un comentario privado', priv1);
  const privDoc = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tareaId}/privados?alumnoId=${hijo.id}`);
  ok(privDoc.status === 200 && privDoc.datos.some((c) => c.cuerpo.includes(marca)), 'el maestro lo lee', privDoc.status);
  const resp = await pedir(docente.token, 'POST', `/tenants/${T}/tareas/${tareaId}/privados`, { alumnoId: hijo.id, cuerpo: 'Te lo explico mañana en clase.' });
  ok(resp.status < 300, 'el maestro responde en privado', resp.status);
  const privTut = await pedir(tutor.token, 'GET', `/tenants/${T}/tareas/${tareaId}/privados?alumnoId=${hijo.id}`);
  ok(privTut.status === 200 && privTut.datos.length >= 2, 'la familia del alumno ve la conversación', privTut.status);
  const publico = await pedir(tutor.token, 'GET', `/tenants/${T}/tareas/${tareaId}/comentarios`);
  ok(!JSON.stringify(publico.datos ?? '').includes(marca + ''), 'lo privado NO aparece en el hilo público del grupo', publico.status);
  const sinAlumno = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tareaId}/privados`);
  ok(sinAlumno.status === 400, 'el maestro tiene que decir de qué alumno', sinAlumno.status);
  if (process.env.E2E_OTRO) {
    const ajenoPriv = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tareaId}/privados?alumnoId=${JSON.parse(process.env.E2E_OTRO).alumnoId}`);
    ok(ajenoPriv.status === 404, 'no se lee la conversación de un alumno ajeno al curso', ajenoPriv.status);
  }

  /* ── 7f. Notas en borrador ── */
  seccion('Notas en borrador');
  const tb = await pedir(docente.token, 'POST', `/tenants/${T}/cursos/${curso.id}/tareas`, { titulo: `E2E borrador ${marca}`, descripcion: 'Notas en borrador', venceEn: enDias(3) });
  await pedir(docente.token, 'PATCH', `/tenants/${T}/tareas/${tb.datos.id}/reglas`, { tipoEntrega: 'TEXTO', intentosMax: 2, notasEnBorrador: true });
  const envB = await pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tb.datos.id}/intentos`, (() => { const f = new FormData(); f.append('texto', 'Mi respuesta'); return f; })());
  ok(envB.status < 300, 'el alumno entrega una tarea con notas en borrador', envB.status);
  const intB = (await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tb.datos.id}/intentos?alumnoId=${hijo.id}`)).datos?.intentos?.[0];
  const calB = await pedir(docente.token, 'PATCH', `/tenants/${T}/intentos/${intB?.id}`, { calificacion: 85, observacion: `Bien hecho ${marca}` });
  ok(calB.status < 300 && calB.datos?.calificacionBorrador === 85 && calB.datos?.calificacion === null, 'el maestro califica: queda en borrador', calB.datos);
  const verAluB = await pedir(alumno.token, 'GET', `/tenants/${T}/tareas/${tb.datos.id}/intentos`);
  const iAlu = verAluB.datos?.intentos?.[0] ?? {};
  ok(iAlu.calificacion === null && iAlu.observacion === null && !('calificacionBorrador' in iAlu) && !JSON.stringify(verAluB.datos).includes(marca),
    'el alumno NO ve ni la nota ni el comentario en borrador', iAlu);
  const cursoTut = await pedir(tutor.token, 'GET', `/tenants/${T}/cursos/${curso.id}`);
  const entTut = (cursoTut.datos?.tareas ?? []).find((t) => t.id === tb.datos.id)?.entregas?.[0] ?? {};
  ok(entTut.calificacion == null && !('calificacionBorrador' in entTut), 'la familia tampoco la ve en el curso', entTut);
  const bandB = await pedir(docente.token, 'GET', `/tenants/${T}/tareas/${tb.datos.id}/entregas`);
  const filaB = (bandB.datos?.filas ?? bandB.datos?.alumnos ?? []).find?.((f) => f.alumnoId === hijo.id);
  ok(filaB?.calificacionBorrador === 85 && filaB?.calificacion === null, 'el maestro ve su borrador en la lista de entregas', filaB);
  const apagar = await pedir(docente.token, 'PATCH', `/tenants/${T}/tareas/${tb.datos.id}/reglas`, { notasEnBorrador: false });
  ok(apagar.status === 409, 'no se quita el borrador con notas sin publicar', apagar.status);
  const pub = await pedir(docente.token, 'POST', `/tenants/${T}/tareas/${tb.datos.id}/notas/publicar`);
  ok(pub.status < 300 && pub.datos?.publicadas === 1, 'el maestro publica las notas', pub.datos);
  const verAluP = (await pedir(alumno.token, 'GET', `/tenants/${T}/tareas/${tb.datos.id}/intentos`)).datos?.intentos?.[0] ?? {};
  ok(verAluP.calificacion === 85 && String(verAluP.observacion).includes(marca), 'ya publicada, el alumno ve su nota y el comentario', verAluP);
  const pub2 = await pedir(docente.token, 'POST', `/tenants/${T}/tareas/${tb.datos.id}/notas/publicar`);
  ok(pub2.datos?.publicadas === 0, 'publicar otra vez no cambia nada', pub2.datos);
  const pubAlu = await pedir(alumno.token, 'POST', `/tenants/${T}/tareas/${tb.datos.id}/notas/publicar`);
  ok(pubAlu.status === 403, 'el alumno NO publica notas', pubAlu.status);

  /* ── 8. Aislamiento entre planteles (E2E_OTRO = salida de otro-plantel.cjs) ── */
  if (process.env.E2E_OTRO) {
    seccion('Aislamiento entre planteles');
    const otroP = JSON.parse(process.env.E2E_OTRO);
    const T2 = otroP.tenantId;
    const ajenos = [
      [admin, 'GET', `/tenants/${T2}/alumnos`, undefined, 'dirección NO ve los alumnos de otro plantel'],
      [admin, 'GET', `/tenants/${T2}/colegiaturas/cargos`, undefined, 'dirección NO ve los cargos de otro plantel'],
      [tutor, 'GET', `/tenants/${T2}/familia/hijos`, undefined, 'el tutor NO entra a otro plantel'],
      [alumno, 'GET', `/tenants/${T2}/mi-aula/lo-que-sigue`, undefined, 'el alumno NO entra a otro plantel'],
      [docente, 'GET', `/tenants/${T2}/docentes/mis-cursos`, undefined, 'el maestro NO entra a otro plantel'],
    ];
    for (const [quien, metodo, ruta, cuerpo, que] of ajenos) {
      const r = await pedir(quien.token, metodo, ruta, cuerpo);
      ok(r.status === 403 || r.status === 404, que, r.status);
    }
    // Lo más peligroso: la ruta es del plantel propio pero el id es de otro.
    const pagaAjeno = await pedir(tutor.token, 'POST', `/tenants/${T}/colegiaturas/pagar`, { cargoIds: [otroP.cargoId], medio: 'STRIPE' });
    ok(pagaAjeno.status === 404 || pagaAjeno.status === 403, 'el tutor NO puede pagar (ni ver) un cargo de otro plantel con su ruta', pagaAjeno);
    const cajaAjena = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/caja`, {
      cargoIds: [otroP.cargoId],
      medio: 'EFECTIVO',
      recibidoCentavos: 500000,
    });
    ok(cajaAjena.status === 404 || cajaAjena.status === 403, 'caja NO puede cobrar un cargo de otro plantel', cajaAjena);
    const condonaAjeno = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/cargos/${otroP.cargoId}/condonar`, { motivo: 'prueba de aislamiento' });
    ok(condonaAjeno.status === 404 || condonaAjeno.status === 403, 'dirección NO puede condonar un cargo de otro plantel', condonaAjeno);
    const cuentaAjena = await pedir(admin.token, 'POST', `/tenants/${T}/alumnos/${otroP.alumnoId}/cuenta`, { email: `ajeno.${marca}@e2e.test`, password: PASS });
    ok(cuentaAjena.status === 404 || cuentaAjena.status === 403, 'dirección NO puede dar cuenta a un alumno de otro plantel', cuentaAjena.status);
    const incAjena = await pedir(admin.token, 'POST', `/tenants/${T}/incidencias`, { alumnoId: otroP.alumnoId, tipo: 'CONDUCTA', gravedad: 'LEVE', ocurrioEn: new Date().toISOString(), descripcion: 'Prueba de aislamiento entre planteles.' });
    ok(incAjena.status === 404 || incAjena.status === 403, 'dirección NO levanta un reporte de un alumno de otro plantel', incAjena.status);
    const fichaAjena = await pedir(admin.token, 'GET', `/tenants/${T}/alumnos/${otroP.alumnoId}/ficha-medica`);
    ok(fichaAjena.status === 404 || fichaAjena.status === 403, 'dirección NO abre la ficha médica de un alumno de otro plantel', fichaAjena.status);
    const expedienteAjeno = await pedir(admin.token, 'GET', `/tenants/${T}/alumnos/${otroP.alumnoId}/expediente`);
    ok(expedienteAjeno.status === 404 || expedienteAjeno.status === 403, 'dirección NO abre el expediente de un alumno de otro plantel', expedienteAjeno.status);
    const generarAjeno = await pedir(admin.token, 'POST', `/tenants/${T}/colegiaturas/cargos/generar`, {
      conceptoId: otroP.conceptoId,
      cicloId: ciclo.id,
      grupoId: hijo.grupo?.id,
      periodos: [{ periodo: '2030-01', venceEn: enDias(30) }],
    });
    ok(generarAjeno.status === 404 || generarAjeno.status === 403 || generarAjeno.status === 400, 'no se pueden emitir cargos con un concepto de otro plantel', generarAjeno);
  }
}

main()
  .catch((e) => {
    console.error('\nSe detuvo:', e);
    fallas.push(`excepción: ${e.message}`);
  })
  .finally(() => {
    console.log(`\n${pasos - fallas.length}/${pasos} comprobaciones bien.`);
    if (fallas.length) {
      console.log('Fallaron:\n' + fallas.map((f) => `  - ${f}`).join('\n'));
      process.exit(1);
    }
  });
