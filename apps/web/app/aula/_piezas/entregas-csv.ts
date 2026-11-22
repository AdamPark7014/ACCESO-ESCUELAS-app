import type { FilaDeEntrega } from '../../../lib/api';

/**
 * Las entregas de una tarea como CSV, para la libreta de la maestra o para
 * pegarlas en su hoja de cálculo.
 *
 * Lleva nombre, estado, fecha y nota. **No lleva la retroalimentación**: es
 * privada de cada alumno y su familia, y un archivo suelto en el escritorio
 * de una computadora compartida no es lugar para ella.
 *
 * Las celdas que empiezan con `= + - @` se neutralizan con un apóstrofo: un
 * nombre que empieza por «=» no se ejecuta como fórmula al abrirlo en Excel.
 */
export function csvDeEntregas(filas: readonly FilaDeEntrega[]): string {
  const encabezado = ['Alumno', 'Estado', 'Entregada', 'Fuera de plazo', 'Calificación'];
  const lineas = [encabezado, ...filas.map((f) => [
    f.nombre,
    !f.entrego ? 'Sin entregar' : f.calificacion === null ? 'Por calificar' : 'Calificada',
    f.enviadaEn ? f.enviadaEn.slice(0, 10) : '',
    f.fueraDePlazo ? 'Sí' : '',
    f.calificacion === null ? '' : String(f.calificacion),
  ])];
  return lineas.map((l) => l.map(celda).join(',')).join('\r\n') + '\r\n';
}

function celda(valor: string): string {
  let v = valor;
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
