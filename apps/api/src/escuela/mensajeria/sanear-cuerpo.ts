/** CURP oficial: 18 caracteres. Nunca va en un aviso a tutores. */
const CURP =
  /\b[A-Z][AEIOUX][A-Z]{2}\d{6}[HM][A-Z]{5}[0-9A-Z]\d\b/gi;

/** Plantillas / foto de rostro: no pertenecen al cuerpo de una notificación. */
const BIOMETRICO =
  /\b(photoData|photoUrl|faceTemplate|templateData|faceData|faceId)\b\s*[:=]?\s*\S*/gi;

export function sanearCuerpoNotificacion(texto: string): string {
  return texto.replace(CURP, '[redactado]').replace(BIOMETRICO, '[redactado]');
}

export function cuerpoTienePii(texto: string): boolean {
  CURP.lastIndex = 0;
  BIOMETRICO.lastIndex = 0;
  return CURP.test(texto) || BIOMETRICO.test(texto);
}
