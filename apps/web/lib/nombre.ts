/**
 * El nombre de pila para saludar: «Ing. Pablo Arriaga» → «Pablo».
 * Antes se tomaba la primera palabra y el panel decía «Hola, Ing..».
 */
const TITULOS = new Set([
  'ing', 'ing.', 'lic', 'lic.', 'mtro', 'mtro.', 'mtra', 'mtra.', 'dr', 'dr.', 'dra', 'dra.',
  'prof', 'prof.', 'profa', 'profa.', 'psic', 'psic.', 'c.p.', 'cp', 'sr', 'sr.', 'sra', 'sra.',
  'srta', 'srta.', 'arq', 'arq.', 'mvz', 'q.f.b.', 'l.a.e.',
]);

export function nombreDePila(nombre: string | null | undefined): string {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean);
  const primera = partes.find((p) => !TITULOS.has(p.toLowerCase()));
  return primera ?? '';
}
