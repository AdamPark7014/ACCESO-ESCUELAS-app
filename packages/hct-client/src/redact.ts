/**
 * Quita credenciales de un objeto antes de mandarlo a un log o a una respuesta
 * de error. Sin esto, un `console.error(err)` con el body de HCT filtra el SK.
 */
const PROHIBIDOS = new Set([
  'password',
  'passwordactual',
  'passwordnueva',
  'secretkey',
  'secret_key',
  'appkey',
  'app_key',
  'appsecret',
  'app_secret',
  'hik_app_secret',
  'accesstoken',
  'access_token',
  'token',
  'authorization',
  'signsecret',
  'partnersecret',
]);

export function sanearParaLog(valor: unknown, profundidad = 0): unknown {
  if (valor === null || valor === undefined) return valor;
  if (profundidad > 4) return '[…]';
  if (Array.isArray(valor)) {
    return valor.slice(0, 50).map((v) => sanearParaLog(v, profundidad + 1));
  }
  if (typeof valor === 'object') {
    const salida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      salida[k] = PROHIBIDOS.has(k.toLowerCase())
        ? '[oculto]'
        : sanearParaLog(v, profundidad + 1);
    }
    return salida;
  }
  if (typeof valor === 'string' && valor.length > 500) {
    return `${valor.slice(0, 500)}…[${valor.length} caracteres]`;
  }
  return valor;
}
