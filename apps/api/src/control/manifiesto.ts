import type { Manifiesto } from './contrato';

/**
 * Lo que la consola central de Zynora sabe de esta plataforma: qué campos
 * tiene una escuela, qué planes, qué métricas y qué puede hacer la consola.
 * Refleja exactamente lo que acepta `ConsolaService` (alta y editar).
 * Si agregas un campo aquí, súbele `versionEsquema`.
 *
 * Alta sin código (bloque 1, 07-12-2026): la plantilla y los niveles solo se fijan al dar de alta. El contrato
 * admite listas de objetos, así que los niveles van como lista; si la consola no manda niveles, la plataforma
 * toma los de la plantilla (todos los grados, un grupo A por grado). El armado fino —más grupos, maestros,
 * alumnos— se hace dentro de QuillSlate, no desde la consola.
 */
export const MANIFIESTO: Manifiesto = {
  versionContrato: '1',
  producto: 'escolar',
  nombre: 'QuillSlate',
  descripcion: 'K-12 y universidad: control escolar, aula, acceso Hikvision y colegiaturas con comisión.',
  // 3 (07-12-2026): plantilla, niveles, alumnos contratados, CCT y cuenta de control escolar en el alta.
  versionEsquema: 3,
  moneda: 'MXN',
  capacidades: ['suspender', 'cobro', 'metricas', 'soporte'],
  planes: [{ clave: 'por-alumno', titulo: 'Cuota anual por alumno', cobro: 'por-usuario-anual' }],
  metricas: [
    { clave: 'alumnos', titulo: 'Alumnos activos', unidad: 'conteo', agregado: 'ultimo' },
    { clave: 'cobrado', titulo: 'Colegiaturas cobradas', unidad: 'centavos', agregado: 'suma' },
    { clave: 'comision', titulo: 'Comisión de la plataforma', unidad: 'centavos', agregado: 'suma' },
  ],
  esquemaCliente: {
    type: 'object',
    required: ['slug', 'cicloNombre', 'cicloInicio', 'cicloFin'],
    properties: {
      slug: {
        type: 'string',
        title: 'Clave de la escuela',
        description: 'De 3 a 40 letras minúsculas, números o guiones.',
        pattern: '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$',
        'x-escritura': 'solo-alta',
        'x-grupo': 'General',
        'x-orden': 1,
        'x-columna': true,
      },
      cicloNombre: { type: 'string', title: 'Ciclo vigente', description: 'Por ejemplo 2026-2027.', minLength: 4, maxLength: 40, 'x-escritura': 'solo-alta', 'x-grupo': 'General', 'x-orden': 2 },
      cicloInicio: { type: 'string', format: 'fecha', title: 'Inicio del ciclo', 'x-escritura': 'solo-alta', 'x-grupo': 'General', 'x-orden': 3 },
      cicloFin: { type: 'string', format: 'fecha', title: 'Fin del ciclo', 'x-escritura': 'solo-alta', 'x-grupo': 'General', 'x-orden': 4 },
      plantilla: {
        type: 'string',
        title: 'Tipo de institución',
        description: 'Arma niveles, grupos y materias SEP. Sin plantilla, la escuela nace vacía.',
        enum: ['PREESCOLAR_PRIMARIA', 'SECUNDARIA', 'PREPA_SEMESTRAL', 'UNIVERSIDAD', 'MIXTA'],
        'x-opciones': ['Preescolar y primaria', 'Secundaria', 'Prepa semestral', 'Universidad', 'Mixta'],
        'x-escritura': 'solo-alta',
        'x-grupo': 'Institución',
        'x-orden': 1,
        'x-columna': true,
      },
      niveles: {
        type: 'array',
        title: 'Niveles',
        description: 'Opcional. Sin niveles se toman los de la plantilla, con un grupo A por grado.',
        maxItems: 5,
        'x-escritura': 'solo-alta',
        'x-grupo': 'Institución',
        'x-orden': 2,
        items: {
          type: 'object',
          title: 'Nivel',
          required: ['nivel'],
          properties: {
            nivel: {
              type: 'string',
              title: 'Nivel',
              enum: ['PREESCOLAR', 'PRIMARIA', 'SECUNDARIA', 'PREPARATORIA', 'UNIVERSIDAD'],
              'x-opciones': ['Preescolar', 'Primaria', 'Secundaria', 'Preparatoria', 'Universidad'],
              'x-orden': 1,
            },
            grados: { type: 'integer', title: 'Grados', minimum: 1, maximum: 12, 'x-orden': 2 },
            gruposPorGrado: { type: 'integer', title: 'Grupos por grado', description: '1 = solo A; 26 = de la A a la Z.', minimum: 1, maximum: 26, 'x-orden': 3 },
            cupo: { type: 'integer', title: 'Cupo por grupo', minimum: 1, maximum: 60, 'x-unidad': 'alumnos', 'x-orden': 4 },
          },
        },
      },
      alumnosContratados: { type: 'integer', title: 'Alumnos contratados', minimum: 1, maximum: 100_000, 'x-unidad': 'alumnos', 'x-escritura': 'solo-alta', 'x-grupo': 'Institución', 'x-orden': 3, 'x-columna': true },
      cct: { type: 'string', title: 'CCT o RVOE', description: 'Clave de Centro de Trabajo de la SEP (p. ej. 21PPR0123X) o el RVOE.', minLength: 4, maxLength: 40, 'x-escritura': 'solo-alta', 'x-grupo': 'Institución', 'x-orden': 4 },
      controlEscolar: {
        type: 'object',
        title: 'Control escolar',
        description: 'Opcional: una segunda cuenta, de control escolar, con invitación.',
        'x-grupo': 'Institución',
        properties: {
          nombre: { type: 'string', title: 'Nombre de control escolar', minLength: 3, maxLength: 150, 'x-escritura': 'solo-alta', 'x-orden': 5 },
          correo: { type: 'string', format: 'email', title: 'Correo de control escolar', 'x-escritura': 'solo-alta', 'x-orden': 6 },
        },
      },
      alumnosActivos: { type: 'integer', title: 'Alumnos activos', 'x-unidad': 'alumnos', 'x-escritura': 'nunca', 'x-grupo': 'General', 'x-orden': 5, 'x-columna': true },
      usuariosActivos: { type: 'integer', title: 'Cuentas activas', 'x-unidad': 'cuentas', 'x-escritura': 'nunca', 'x-grupo': 'General', 'x-orden': 6 },
      cuotaAnualCentavos: { type: 'integer', format: 'dinero', title: 'Cuota anual por alumno', minimum: 0, maximum: 10_000_000, default: 30_000, 'x-grupo': 'Cobro', 'x-orden': 1, 'x-columna': true },
      politicaCobro: {
        type: 'string',
        title: 'Quién paga la plataforma',
        enum: ['ESCUELA', 'FAMILIA', 'HIBRIDO'],
        'x-opciones': ['La escuela', 'Las familias', 'Mixto'],
        default: 'HIBRIDO',
        'x-grupo': 'Cobro',
        'x-orden': 2,
      },
      comisionBps: { type: 'integer', format: 'bps', title: 'Comisión por colegiatura', minimum: 0, maximum: 1000, default: 100, 'x-grupo': 'Cobro', 'x-orden': 3, 'x-columna': true },
      comisionMinCentavos: { type: 'integer', format: 'dinero', title: 'Comisión mínima', minimum: 0, maximum: 1000, 'x-grupo': 'Cobro', 'x-orden': 4 },
      marca: {
        type: 'object',
        title: 'Marca',
        'x-grupo': 'Marca',
        properties: {
          nombreCorto: { type: 'string', title: 'Nombre corto', maxLength: 40, 'x-orden': 1 },
          color: { type: 'string', format: 'color', title: 'Color principal', 'x-orden': 2 },
        },
      },
      cobroEnLinea: {
        type: 'string',
        title: 'Cobro en línea',
        enum: ['ninguno', 'stripe', 'mercadopago', 'ambos'],
        'x-opciones': ['Sin conectar', 'Stripe', 'Mercado Pago', 'Stripe y Mercado Pago'],
        'x-escritura': 'nunca',
        'x-grupo': 'Integraciones',
        'x-columna': true,
      },
    },
  },
};
