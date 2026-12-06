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
  // Verificación en dos pasos: el código de respaldo, el desafío del login, el secreto y lo que sirve para armar el QR.
  // (El código de seis números de la app es `codigo`, que se oculta solo en `/auth/2fa/*`: `codigo` también nombra
  // cosas que sí deben leerse en otras bitácoras.)
  'respaldo',
  'codigosrespaldo',
  'desafio',
  'secreto',
  'otpauth',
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
  // Nota reservada de un justificante (puede ser un dato de salud de un menor): se lee en el sistema, no aquí.
  'notareservada',
  // Incidencias: lo que pasó con un menor se lee en el sistema, no en la bitácora.
  'descripcion',
  'medidas',
  'cierre',
  // Mensajes directos maestro-familia (05-12-2026): lo que dice un mensaje, un comentario privado o un comunicado se
  // lee en el sistema, nunca en la bitácora. La bitácora guarda que se mandó, quién y a qué conversación.
  'cuerpo',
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

/**
 * El cuerpo de una petición tal como se guarda en la bitácora, antes de `sanear`.
 *
 * Al registrar un justificante, un cliente viejo todavía manda el motivo como texto libre en `motivo` (la web y las
 * apps anteriores al motivo por categoría): casi siempre es un dato de salud de un menor, así que ahí —y solo ahí—
 * `motivo` no se guarda. En las demás rutas `motivo` es el porqué de una condonación o un rechazo y sí queda.
 */
export function cuerpoParaBitacora(metodo: string | undefined, ruta: string | undefined, cuerpo: unknown): unknown {
  if (metodo !== 'POST' || !cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return cuerpo;
  const sinConsulta = (ruta ?? '').split('?')[0];
  // El código de la app (seis números) es una credencial vigente unos segundos: nunca a la bitácora.
  if (/\/auth\/2fa(?:\/|$)/.test(sinConsulta) && 'codigo' in (cuerpo as Record<string, unknown>)) {
    return { ...(cuerpo as Record<string, unknown>), codigo: '[oculto]' };
  }
  if (!/\/tenants\/[^/]+\/justificantes\/?$/.test(sinConsulta)) return cuerpo;
  if (!('motivo' in (cuerpo as Record<string, unknown>))) return cuerpo;
  return { ...(cuerpo as Record<string, unknown>), motivo: '[oculto]' };
}

