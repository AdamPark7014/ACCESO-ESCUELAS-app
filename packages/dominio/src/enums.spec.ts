/**
 * La prueba que impide que este paquete mienta.
 *
 * Los enums de aquí son una copia de los de Prisma. Una copia se desincroniza
 * el día que alguien agrega un `EstadoCargo` nuevo y no baja a tocar la web —
 * y entonces un `switch` exhaustivo deja de serlo sin que nada avise. Así que
 * en vez de confiar, se lee `schema.prisma` y se compara miembro por miembro.
 *
 * Si esta prueba falla: agrega el miembro en `enums.ts`, no la relajes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  CALENDARIOS_REGLA_ACCESO,
  CANALES_NOTIFICACION,
  CLASIFICACIONES_PASO,
  EFECTOS_REGLA_ACCESO,
  ESTADOS_ALERTA_ACCESO,
  TIPOS_INCIDENCIA,
  GRAVEDADES_INCIDENCIA,
  ESTADOS_INCIDENCIA,
  ESTADOS_ASISTENCIA_CLASE,
  ESTADOS_ARCO,
  ESTADOS_AVISO,
  ESTADOS_CARGO,
  ESTADOS_CONSENTIMIENTO,
  ESTADOS_PAGO_INTENTO,
  ESTADOS_PUERTA,
  ESTADOS_VISITA,
  MEDIOS_CONSENTIMIENTO,
  MOTIVOS_BLOQUEO,
  NIVELES_ESCOLARES,
  ORIGENES_MARCAJE,
  PAPELES_ALCANCE,
  TIPOS_TOKEN_ACCESO,
  CUANDO_RESPUESTAS,
  NIVELES_EXAMEN,
  AL_SALIR_EXAMEN,
  DIFICULTADES_PREGUNTA,
  TIPOS_CONCEPTO,
  ESTADOS_CARGO_FAMILIA,
  ESTADOS_REPORTE_CONVERSACION,
  LADOS_CONVERSACION,
  ORIGENES_REPORTE_CONVERSACION,
  TIPOS_DESTINO_COMUNICADO,
  RECARGO_MODOS,
  MEDIOS_PAGO_COLEGIO,
  ESTADOS_PAGO_COLEGIO,
  ESTADOS_CUENTA_COBRO,
  CATEGORIAS_JUSTIFICANTE,
  ESTADOS_JUSTIFICANTE,
  CUENTAS_INTENTO,
  TIPOS_ENTREGA,
  ESTADOS_INTENTO,
  REVISIONES_ARCHIVO,
  PAPELES_DOCENTE,
  POLITICAS_COBRO,
  PROPOSITOS_CONSENTIMIENTO,
  PROVEEDORES_PAGO,
  QUIENES_PAGAN,
  ROLES_USUARIO,
  RolUsuario,
  SENTIDOS_PASO,
  SENTIDOS_REGLA_ACCESO,
  SEVERIDADES_ALERTA,
  TIPOS_ARCO,
  TIPOS_DIA_NO_LABORABLE,
  TIPOS_NOTIFICACION,
  TIPOS_PERSONA,
  TIPOS_INSTITUCION,
  ORGANIZACIONES_NIVEL,
  PERIODICIDADES,
  CALENDARIOS,
  NIVELES_IA,
  ESTADOS_DEFENSA,
  ESTADOS_CURSO,
  ORIGENES_INSCRIPCION,
  ESTADOS_INSCRIPCION,
  MOTIVOS_BLOQUEO_INSCRIPCION,
} from './enums';

const RAIZ = join(__dirname, '..', '..', '..');
const SCHEMA = readFileSync(join(RAIZ, 'apps', 'api', 'prisma', 'schema.prisma'), 'utf8');

/** Miembros de un `enum X { ... }` del schema, ignorando comentarios `///`. */
function miembrosPrisma(nombre: string): string[] {
  const bloque = new RegExp(`enum\\s+${nombre}\\s*\\{([^}]*)\\}`, 'm').exec(SCHEMA);
  assert.ok(bloque, `El enum ${nombre} ya no existe en schema.prisma`);
  return bloque[1]
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('/'))
    .map((l) => l.split(/\s+/)[0]);
}

const PAREJAS: Array<[string, readonly string[]]> = [
  ['RolUsuario', ROLES_USUARIO],
  ['NivelEscolar', NIVELES_ESCOLARES],
  ['EstadoCargo', ESTADOS_CARGO],
  ['QuienPaga', QUIENES_PAGAN],
  ['SentidoPaso', SENTIDOS_PASO],
  // Nació como unión del dominio (`acceso.ts`) y ahora también es un enum de
  // Prisma: `AsistenciaMarcaje.clasificacion` la guarda. Los dos lados tienen
  // que decir lo mismo, que es de lo que se encarga esta prueba.
  ['ClasificacionPaso', CLASIFICACIONES_PASO],
  // El hermano de `ClasificacionPaso`: uno dice cómo cuenta el paso y el otro
  // quién lo produjo. Los dos existen para no mezclar cosas de distinta
  // naturaleza en el mismo informe.
  ['OrigenMarcaje', ORIGENES_MARCAJE],
  ['TipoArco', TIPOS_ARCO],
  ['EstadoArco', ESTADOS_ARCO],
  ['PropositoConsentimiento', PROPOSITOS_CONSENTIMIENTO],
  ['EstadoConsentimiento', ESTADOS_CONSENTIMIENTO],
  ['MedioConsentimiento', MEDIOS_CONSENTIMIENTO],
  ['CanalNotificacion', CANALES_NOTIFICACION],
  ['TipoNotificacion', TIPOS_NOTIFICACION],
  ['EstadoAviso', ESTADOS_AVISO],
  ['TipoDiaNoLaborable', TIPOS_DIA_NO_LABORABLE],
  ['PapelAlcance', PAPELES_ALCANCE],
  ['TipoTokenAcceso', TIPOS_TOKEN_ACCESO],
  ['CuandoRespuestas', CUANDO_RESPUESTAS],
  ['NivelExamen', NIVELES_EXAMEN],
  ['AlSalirExamen', AL_SALIR_EXAMEN],
  ['DificultadPregunta', DIFICULTADES_PREGUNTA],
  ['TipoConcepto', TIPOS_CONCEPTO],
  ['EstadoCargoFamilia', ESTADOS_CARGO_FAMILIA],
  ['RecargoModo', RECARGO_MODOS],
  ['MedioPagoColegio', MEDIOS_PAGO_COLEGIO],
  ['EstadoPagoColegio', ESTADOS_PAGO_COLEGIO],
  ['EstadoCuentaCobro', ESTADOS_CUENTA_COBRO],
  ['CategoriaJustificante', CATEGORIAS_JUSTIFICANTE],
  ['EstadoJustificante', ESTADOS_JUSTIFICANTE],
  ['CuentaIntento', CUENTAS_INTENTO],
  ['TipoEntrega', TIPOS_ENTREGA],
  ['EstadoIntento', ESTADOS_INTENTO],
  ['RevisionArchivo', REVISIONES_ARCHIVO],
  ['PapelDocente', PAPELES_DOCENTE],
  ['ProveedorPago', PROVEEDORES_PAGO],
  ['EstadoPagoIntento', ESTADOS_PAGO_INTENTO],
  ['PoliticaCobro', POLITICAS_COBRO],
  ['TipoPersona', TIPOS_PERSONA],
  ['EstadoVisita', ESTADOS_VISITA],
  ['EfectoReglaAcceso', EFECTOS_REGLA_ACCESO],
  ['SentidoReglaAcceso', SENTIDOS_REGLA_ACCESO],
  ['CalendarioReglaAcceso', CALENDARIOS_REGLA_ACCESO],
  ['SeveridadAlerta', SEVERIDADES_ALERTA],
  ['EstadoAlertaAcceso', ESTADOS_ALERTA_ACCESO],
  ['TipoIncidencia', TIPOS_INCIDENCIA],
  ['GravedadIncidencia', GRAVEDADES_INCIDENCIA],
  ['EstadoIncidencia', ESTADOS_INCIDENCIA],
  ['EstadoAsistenciaClase', ESTADOS_ASISTENCIA_CLASE],
  ['TipoDestinoComunicado', TIPOS_DESTINO_COMUNICADO],
  ['LadoConversacion', LADOS_CONVERSACION],
  ['OrigenReporteConversacion', ORIGENES_REPORTE_CONVERSACION],
  ['EstadoReporteConversacion', ESTADOS_REPORTE_CONVERSACION],
  ['TipoInstitucion', TIPOS_INSTITUCION],
  ['OrganizacionNivel', ORGANIZACIONES_NIVEL],
  ['Periodicidad', PERIODICIDADES],
  ['Calendario', CALENDARIOS],
  ['NivelIA', NIVELES_IA],
  ['EstadoDefensa', ESTADOS_DEFENSA],
  ['EstadoCurso', ESTADOS_CURSO],
  ['OrigenInscripcion', ORIGENES_INSCRIPCION],
  ['EstadoInscripcion', ESTADOS_INSCRIPCION],
  ['MotivoBloqueoInscripcion', MOTIVOS_BLOQUEO_INSCRIPCION],
];

describe('los enums coinciden con schema.prisma', () => {
  for (const [nombre, copia] of PAREJAS) {
    it(`${nombre}`, () => {
      assert.deepEqual([...copia], miembrosPrisma(nombre));
    });
  }

  it('no se olvidó ningún enum del schema', () => {
    const enElSchema = [...SCHEMA.matchAll(/enum\s+(\w+)\s*\{/g)].map((m) => m[1]).sort();
    const cubiertos = PAREJAS.map(([n]) => n).sort();
    assert.deepEqual(enElSchema, cubiertos);
  });
});

describe('uniones que no vienen de Prisma', () => {
  it('EstadoPuerta es el de salud-puertas.ts', () => {
    const fuente = readFileSync(
      join(RAIZ, 'apps', 'api', 'src', 'escuela', 'dominio', 'salud-puertas.ts'),
      'utf8',
    );
    for (const estado of ESTADOS_PUERTA) {
      assert.ok(fuente.includes(`'${estado}'`), `salud-puertas.ts ya no usa ${estado}`);
    }
  });

  it('MotivoBloqueo es el de consentimiento.ts', () => {
    const fuente = readFileSync(
      join(RAIZ, 'apps', 'api', 'src', 'escuela', 'dominio', 'consentimiento.ts'),
      'utf8',
    );
    for (const motivo of MOTIVOS_BLOQUEO) {
      assert.ok(fuente.includes(`'${motivo}'`), `consentimiento.ts ya no usa ${motivo}`);
    }
  });
});

describe('el objeto enum sirve para poblar un <select>', () => {
  it('cada llave apunta a su propio nombre', () => {
    assert.equal(RolUsuario.DIRECTOR, 'DIRECTOR');
    assert.deepEqual(Object.keys(RolUsuario), [...ROLES_USUARIO]);
  });

  it('está congelado: nadie le agrega un rol en caliente', () => {
    assert.ok(Object.isFrozen(RolUsuario));
  });
});
