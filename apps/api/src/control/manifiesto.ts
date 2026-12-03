import type { Manifiesto } from './contrato';

/**
 * Lo que la consola central de Zynora sabe de esta plataforma: qué campos
 * tiene una escuela, qué planes, qué métricas y qué puede hacer la consola.
 * Refleja exactamente lo que acepta `ConsolaService` (alta y editar).
 * Si agregas un campo aquí, súbele `versionEsquema`.
 */
export const MANIFIESTO: Manifiesto = {
  versionContrato: '1',
  producto: 'escolar',
  nombre: 'QuillSlate',
  descripcion: 'K-12 y universidad: control escolar, aula, acceso Hikvision y colegiaturas con comisión.',
  versionEsquema: 2,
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
