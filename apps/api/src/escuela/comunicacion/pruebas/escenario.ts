import { UnprocessableEntityException } from '@nestjs/common';
import type { UsuarioActual } from '../../../auth/tipos';
import { tipoAceptado } from '../../dominio/intento';
import type { ArchivoSubido } from '../../entregas.service';
import { NotificacionesService } from '../../notificaciones.service';
import { ComunicadosService } from '../comunicados.service';
import { ConversacionesService } from '../conversaciones.service';
import { RevisionConversacionesService } from '../revision-conversaciones.service';
import { VinculosMensajeriaService } from '../vinculos.service';
import { PrismaEnMemoria, type Fila } from './prisma-en-memoria';

/**
 * Un colegio de prueba con dos colegios, varias direcciones, maestras y familias, para probar quién ve qué.
 *
 *  t1 (el colegio de la prueba)
 *    Grupos      g3a Primaria «3.º A» · g4b Primaria «4.º B» · g1s Secundaria «1.º A» · gisc Universidad (carrera isc)
 *    Cursos      c1 Matemáticas (g3a) · c2 Español (g4b) · c3 Historia (g1s) · c4 Cálculo (gisc)
 *    Alumnos     a1 Ana y a2 Luis (g3a, hijos de tu1; Ana además tiene a tu6 sin cuenta y cuenta de alumno)
 *                a3 Mía (g4b, de tu2) · a4 Omar (g1s, de tu3) · a5 Eva (gisc, de tu4, con cuenta)
 *                a6 (g3a, baja: no activo; de tu5)
 *    Maestras    doc1 da c1 (g3a) · doc2 da c2 (g4b) y dio c1 (ya terminó) · doc3 titular de g1s · docSin nada
 *    Direcciones dirPrim (nivel PRIMARIA) · dirIsc (carrera isc) · dirSin (sin asignación) · rector · adm
 *  t2 (otro colegio) con su propio grupo, alumno, familia y maestra.
 */

export const T1 = 't1';
export const T2 = 't2';

const DESDE = new Date('2026-08-01T00:00:00Z');
const AYER = new Date('2026-12-04T00:00:00Z');

export function usuario(
  id: string,
  rol: UsuarioActual['rol'],
  extra: Partial<UsuarioActual> = {},
): UsuarioActual {
  return { id, email: `${id}@colegio.mx`, nombre: `Nombre ${id}`, rol, tenantId: T1, ...extra };
}

/** Las cuentas de la prueba como llegan del token (`UsuarioActual`). */
export const CUENTAS = {
  adm: usuario('u-adm', 'ADMIN'),
  // Rectoría entra «como» dirección: `RolesGuard` le pone rol DIRECTOR y deja el real aparte.
  rector: usuario('u-rector', 'DIRECTOR', { rolReal: 'RECTOR' }),
  dirPrim: usuario('u-dir-prim', 'DIRECTOR'),
  dirIsc: usuario('u-dir-isc', 'DIRECTOR'),
  dirSin: usuario('u-dir-sin', 'DIRECTOR'),
  doc1: usuario('u-doc1', 'DOCENTE'),
  doc2: usuario('u-doc2', 'DOCENTE'),
  doc3: usuario('u-doc3', 'DOCENTE'),
  docSin: usuario('u-doc-sin', 'DOCENTE'),
  ut1: usuario('u-t1', 'TUTOR', { tutorId: 'tu1' }),
  ut2: usuario('u-t2', 'TUTOR', { tutorId: 'tu2' }),
  ut3: usuario('u-t3', 'TUTOR', { tutorId: 'tu3' }),
  ut4: usuario('u-t4', 'TUTOR', { tutorId: 'tu4' }),
  ua1: usuario('u-a1', 'ALUMNO', { alumnoId: 'a1' }),
  ua5: usuario('u-a5', 'ALUMNO', { alumnoId: 'a5' }),
  // Otro colegio: ids propios, mismas formas.
  adm2: usuario('u-adm-2', 'ADMIN', { tenantId: T2 }),
  doc2x: usuario('u-doc-x', 'DOCENTE', { tenantId: T2 }),
  utx: usuario('u-t-x', 'TUTOR', { tenantId: T2, tutorId: 'tux' }),
  soporte: usuario('u-soporte', 'SUPER_ADMIN', { tenantId: null }),
} satisfies Record<string, UsuarioActual>;

const fila = (o: Fila): Fila => o;

function sembrar(): Record<string, Fila[]> {
  const personas = ['a1:Ana López', 'a2:Luis López', 'a3:Mía Pérez', 'a4:Omar Ruiz', 'a5:Eva Soto', 'a6:Baja Reciente', 'ax:Zoe Otra'];
  const cuentas: Fila[] = [
    ['u-adm', 'ADMIN'],
    ['u-rector', 'RECTOR'],
    ['u-dir-prim', 'DIRECTOR'],
    ['u-dir-isc', 'DIRECTOR'],
    ['u-dir-sin', 'DIRECTOR'],
    ['u-doc1', 'DOCENTE'],
    ['u-doc2', 'DOCENTE'],
    ['u-doc3', 'DOCENTE'],
    ['u-doc-sin', 'DOCENTE'],
  ].map(([id, rol]) => fila({ id, tenantId: T1, rol, activo: true, nombre: `Nombre ${id}`, email: `${id}@colegio.mx` }));
  cuentas.push(
    fila({ id: 'u-t1', tenantId: T1, rol: 'TUTOR', activo: true, tutorId: 'tu1', nombre: 'Marta López' }),
    fila({ id: 'u-t2', tenantId: T1, rol: 'TUTOR', activo: true, tutorId: 'tu2', nombre: 'Pedro Pérez' }),
    fila({ id: 'u-t3', tenantId: T1, rol: 'TUTOR', activo: true, tutorId: 'tu3', nombre: 'Rosa Ruiz' }),
    fila({ id: 'u-t4', tenantId: T1, rol: 'TUTOR', activo: true, tutorId: 'tu4', nombre: 'Sara Soto' }),
    fila({ id: 'u-t5', tenantId: T1, rol: 'TUTOR', activo: true, tutorId: 'tu5', nombre: 'Tutora de la baja' }),
    fila({ id: 'u-a1', tenantId: T1, rol: 'ALUMNO', activo: true, alumnoId: 'a1', nombre: 'Ana López' }),
    fila({ id: 'u-a5', tenantId: T1, rol: 'ALUMNO', activo: true, alumnoId: 'a5', nombre: 'Eva Soto' }),
    // Otro colegio.
    fila({ id: 'u-adm-2', tenantId: T2, rol: 'ADMIN', activo: true, nombre: 'Admin dos' }),
    fila({ id: 'u-doc-x', tenantId: T2, rol: 'DOCENTE', activo: true, nombre: 'Maestra de otro colegio' }),
    fila({ id: 'u-t-x', tenantId: T2, rol: 'TUTOR', activo: true, tutorId: 'tux', nombre: 'Familia de otro colegio' }),
  );
  return {
    persona: personas.map((p) => fila({ id: `p-${p.split(':')[0]}`, nombre: p.split(':')[1] })),
    cicloEscolar: [fila({ id: 'ciclo1', tenantId: T1, vigente: true }), fila({ id: 'ciclo-x', tenantId: T2, vigente: true })],
    programaAcademico: [fila({ id: 'isc', tenantId: T1, nombre: 'Sistemas', activo: true })],
    grupoEscolar: [
      fila({ id: 'g3a', tenantId: T1, cicloId: 'ciclo1', nombre: '3.º A', nivel: 'PRIMARIA', programaId: null, archivadoEn: null }),
      fila({ id: 'g4b', tenantId: T1, cicloId: 'ciclo1', nombre: '4.º B', nivel: 'PRIMARIA', programaId: null, archivadoEn: null }),
      fila({ id: 'g1s', tenantId: T1, cicloId: 'ciclo1', nombre: '1.º A', nivel: 'SECUNDARIA', programaId: null, archivadoEn: null }),
      fila({ id: 'gisc', tenantId: T1, cicloId: 'ciclo1', nombre: 'ISC-1', nivel: 'UNIVERSIDAD', programaId: 'isc', archivadoEn: null }),
      fila({ id: 'gx', tenantId: T2, cicloId: 'ciclo-x', nombre: '3.º A', nivel: 'PRIMARIA', programaId: null, archivadoEn: null }),
    ],
    curso: [
      fila({ id: 'c1', tenantId: T1, grupoId: 'g3a', nombre: 'Matemáticas' }),
      fila({ id: 'c2', tenantId: T1, grupoId: 'g4b', nombre: 'Español' }),
      fila({ id: 'c3', tenantId: T1, grupoId: 'g1s', nombre: 'Historia' }),
      fila({ id: 'c4', tenantId: T1, grupoId: 'gisc', nombre: 'Cálculo' }),
      fila({ id: 'cx', tenantId: T2, grupoId: 'gx', nombre: 'Matemáticas' }),
    ],
    alumno: [
      fila({ id: 'a1', tenantId: T1, personaId: 'p-a1', grupoId: 'g3a', nivel: 'PRIMARIA', activo: true }),
      fila({ id: 'a2', tenantId: T1, personaId: 'p-a2', grupoId: 'g3a', nivel: 'PRIMARIA', activo: true }),
      fila({ id: 'a3', tenantId: T1, personaId: 'p-a3', grupoId: 'g4b', nivel: 'PRIMARIA', activo: true }),
      fila({ id: 'a4', tenantId: T1, personaId: 'p-a4', grupoId: 'g1s', nivel: 'SECUNDARIA', activo: true }),
      fila({ id: 'a5', tenantId: T1, personaId: 'p-a5', grupoId: 'gisc', nivel: 'UNIVERSIDAD', activo: true }),
      fila({ id: 'a6', tenantId: T1, personaId: 'p-a6', grupoId: 'g3a', nivel: 'PRIMARIA', activo: false }),
      fila({ id: 'ax', tenantId: T2, personaId: 'p-ax', grupoId: 'gx', nivel: 'PRIMARIA', activo: true }),
    ],
    tutor: [
      fila({ id: 'tu1', tenantId: T1, nombre: 'Marta López' }),
      fila({ id: 'tu2', tenantId: T1, nombre: 'Pedro Pérez' }),
      fila({ id: 'tu3', tenantId: T1, nombre: 'Rosa Ruiz' }),
      fila({ id: 'tu4', tenantId: T1, nombre: 'Sara Soto' }),
      fila({ id: 'tu5', tenantId: T1, nombre: 'Tutora de la baja' }),
      fila({ id: 'tu6', tenantId: T1, nombre: 'Papá sin cuenta' }),
      fila({ id: 'tux', tenantId: T2, nombre: 'Familia de otro colegio' }),
    ],
    relacionTutorAlumno: [
      fila({ id: 'r1', tutorId: 'tu1', alumnoId: 'a1', parentesco: 'Madre' }),
      fila({ id: 'r2', tutorId: 'tu1', alumnoId: 'a2', parentesco: 'Madre' }),
      fila({ id: 'r3', tutorId: 'tu2', alumnoId: 'a3', parentesco: 'Padre' }),
      fila({ id: 'r4', tutorId: 'tu3', alumnoId: 'a4', parentesco: 'Madre' }),
      fila({ id: 'r5', tutorId: 'tu4', alumnoId: 'a5', parentesco: 'Madre' }),
      fila({ id: 'r6', tutorId: 'tu5', alumnoId: 'a6', parentesco: 'Madre' }),
      fila({ id: 'r7', tutorId: 'tu6', alumnoId: 'a1', parentesco: 'Padre' }),
      fila({ id: 'r8', tutorId: 'tux', alumnoId: 'ax', parentesco: 'Madre' }),
    ],
    usuario: cuentas,
    docenteCurso: [
      fila({ id: 'dc1', tenantId: T1, usuarioId: 'u-doc1', cursoId: 'c1', desde: DESDE, hasta: null }),
      fila({ id: 'dc2', tenantId: T1, usuarioId: 'u-doc2', cursoId: 'c2', desde: DESDE, hasta: null }),
      // doc2 dio Matemáticas de 3.º A hasta ayer: ya no atiende ese grupo.
      fila({ id: 'dc3', tenantId: T1, usuarioId: 'u-doc2', cursoId: 'c1', desde: DESDE, hasta: AYER }),
      fila({ id: 'dcx', tenantId: T2, usuarioId: 'u-doc-x', cursoId: 'cx', desde: DESDE, hasta: null }),
    ],
    asignacionDeAlcance: [
      fila({ id: 'al1', tenantId: T1, usuarioId: 'u-dir-prim', papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', grupoId: null, programaId: null, desde: DESDE, hasta: null }),
      fila({ id: 'al2', tenantId: T1, usuarioId: 'u-dir-isc', papel: 'COORDINADOR_PROGRAMA', nivel: null, grupoId: null, programaId: 'isc', desde: DESDE, hasta: null }),
      fila({ id: 'al3', tenantId: T1, usuarioId: 'u-doc3', papel: 'TITULAR_GRUPO', nivel: null, grupoId: 'g1s', programaId: null, desde: DESDE, hasta: null }),
    ],
  };
}

/** Un PDF mínimo (lo reconoce la firma `%PDF`). */
export const PDF = (nombre = 'circular.pdf'): ArchivoSubido => ({
  originalname: nombre,
  size: 40,
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'),
});

export const PNG = (nombre = 'foto.png'): ArchivoSubido => ({
  originalname: nombre,
  size: 16,
  buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]),
});

/** Un Word de verdad (zip con su índice): lo acepta una entrega, NO un comunicado. */
export const DOCX = (): ArchivoSubido => ({
  originalname: 'carta.docx',
  size: 64,
  buffer: Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('[Content_Types].xml word/document.xml')]),
});

/** Un ejecutable disfrazado de PDF por su extensión. */
export const EXE_DISFRAZADO = (): ArchivoSubido => ({
  originalname: 'circular.pdf',
  size: 64,
  buffer: Buffer.from('MZ\x90\x00 esto es un ejecutable'),
});

export const CON_VIRUS = (): ArchivoSubido => ({
  originalname: 'virus.pdf',
  size: 64,
  buffer: Buffer.from('%PDF-1.4 EICAR-STANDARD-ANTIVIRUS-TEST-FILE'),
});

/** Lo que `EntregasService.verificarArchivos` hace de verdad (tipo real, tamaño, antivirus), sin sus dependencias. */
function entregasFalsa() {
  return {
    verificarArchivos: jest.fn(async (archivos: ArchivoSubido[]) =>
      archivos.map((a) => {
        const tipo = tipoAceptado(a.buffer, a.originalname);
        if (!tipo) throw new UnprocessableEntityException(`«${a.originalname}» no es un tipo aceptado.`);
        if (a.buffer.toString('latin1').includes('EICAR')) {
          throw new UnprocessableEntityException(`«${a.originalname}» trae un virus y no se recibió.`);
        }
        return { nombre: a.originalname, tipo, datos: a.buffer, revision: 'LIMPIO' as const };
      }),
    ),
  };
}

function almacenFalso() {
  const guardados = new Map<string, Buffer>();
  return {
    guardados,
    guardarCifrado: jest.fn(async (llave: string, datos: Buffer) => void guardados.set(llave, datos)),
    leerDescifrado: jest.fn(async (llave: string) => {
      const d = guardados.get(llave);
      if (!d) throw new Error('no está');
      return d;
    }),
    borrar: jest.fn(async (llave: string) => void guardados.delete(llave)),
  };
}

/** Bloque 3: la regla de grupo fijo, como el respaldo de la migración: cada alumno activo, inscrito en las clases de su grupo. */
function conInscripciones(t: Record<string, Fila[]>): Record<string, Fila[]> {
  t.inscripcionSeccion = t.alumno!.filter((a) => a.activo).flatMap((a) =>
    t.curso!
      .filter((c) => c.grupoId === a.grupoId && c.tenantId === a.tenantId)
      .map((c) => fila({ id: `ins-${a.id}-${c.id}`, tenantId: a.tenantId, alumnoId: a.id, cursoId: c.id, origen: 'GRUPO', estado: 'INSCRITO' })),
  );
  return t;
}

export function armar() {
  const prisma = new PrismaEnMemoria(conInscripciones(sembrar()));
  const vinculos = new VinculosMensajeriaService(prisma as never);
  const entregas = entregasFalsa();
  const almacen = almacenFalso();
  const avisos = new NotificacionesService(prisma as never);
  const bitacora = { registrar: jest.fn(async () => undefined) };
  return {
    prisma,
    entregas,
    almacen,
    avisos,
    bitacora,
    vinculos,
    comunicados: new ComunicadosService(prisma as never, vinculos, entregas as never, almacen as never),
    conversaciones: new ConversacionesService(prisma as never, vinculos, avisos),
    revision: new RevisionConversacionesService(prisma as never, vinculos, bitacora as never),
  };
}

/** El destino de un grupo, tal como lo manda la pantalla. */
export const aGrupo = (grupoId: string) => JSON.stringify([{ tipo: 'GRUPO', grupoId }]);
export const aCurso = (cursoId: string) => JSON.stringify([{ tipo: 'CURSO', cursoId }]);
export const aNivel = (nivel: string) => JSON.stringify([{ tipo: 'NIVEL', nivel }]);
export const aPrograma = (programaId: string) => JSON.stringify([{ tipo: 'PROGRAMA', programaId }]);
export const aPlantel = () => JSON.stringify([{ tipo: 'PLANTEL' }]);
