/**
 * Redacción de credenciales para la bitácora. Vive aparte de Nest para que
 * la suite mínima no arrastre Prisma ni el contenedor DI.
 */
const PROHIBIDOS = [
  // Texto libre de menores (entregas y retroalimentación): no se guarda en la bitácora.
  'texto',
  'observacion',
  'password',
  'passwordactual',
  'passwordnueva',
  'passwordhash',
  'secretkey',
  'appkey',
  'accesstoken',
  'apptoken',
  'token',
  'authorization',
  'authdata',
  'vector',
  'signsecret',
  'respaldopin',
  'pincode',
  'qrbase64',
  // `code` es el QR en base64 que devuelve HCT: es una credencial de acceso.
  'code',
  // Biométricos: el body de enrolar-rostro trae Base64 facial. Sin esto, la
  // bitácora guarda ≥500 chars de plantilla pese a ADR-0004 / AGENTS.md.
  'photodata',
  'photourl',
  'personinfo',
  'facedata',
  'facetemplate',
  // Ficha médica (dato sensible, LFPDPPP art. 9): la bitácora guarda que
  // alguien la guardó, nunca lo que dice.
  'tiposangre',
  'alergias',
  'padecimientos',
  'medicamentos',
  'indicaciones',
  'contactos',
  'seguroaseguradora',
  'seguropoliza',
  'mediconombre',
  'medicotelefono',
  // Incidencias: lo que pasó con un menor se lee en el sistema, no en la bitácora.
  'descripcion',
  'medidas',
  'cierre',
];

export function sanear(valor: unknown, profundidad = 0): unknown {
  if (valor === null || valor === undefined) return valor;
  if (profundidad > 4) return '[…]';

  if (Array.isArray(valor)) {
    return valor.slice(0, 50).map((v) => sanear(v, profundidad + 1));
  }

  if (typeof valor === 'object') {
    const salida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      salida[k] = PROHIBIDOS.includes(k.toLowerCase())
        ? '[oculto]'
        : sanear(v, profundidad + 1);
    }
    return salida;
  }

  if (typeof valor === 'string' && valor.length > 500) {
    return `${valor.slice(0, 500)}…[${valor.length} caracteres]`;
  }
  return valor;
}
