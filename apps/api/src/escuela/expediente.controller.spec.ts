import { CLAVE_AUDITAR } from '../auditoria/decoradores/auditar.decorator';
import { CLAVE_ROLES } from '../auth/decoradores/roles.decorator';
import { ExpedienteController } from './expediente.controller';

/* ══════════════════════════════════════════════════════════════════════════
   A2-EXPEDIENTE — que la lectura más sensible del producto deje rastro

   El expediente devuelve, en una sola respuesta, las calificaciones de un
   menor, sus faltas, lo que su familia debe, el correo y el teléfono de sus
   tutores y qué firmaron. Los GET no se auditan por omisión —llenarían la
   bitácora de ruido— y este se pasó meses sin `@Auditar`, así que nadie podía
   saber después quién había abierto el expediente de qué niño.

   Esto se prueba leyendo la metadata y no levantando HTTP porque lo que puede
   romperse es justamente que alguien quite el decorador al editar el
   controlador: el servicio seguiría contestando lo mismo, el typecheck
   seguiría limpio, y la única señal sería un hueco en la bitácora dentro de
   seis meses.
   ══════════════════════════════════════════════════════════════════════════ */

describe('ExpedienteController — auditoría y roles', () => {
  const leer = ExpedienteController.prototype.del;

  it('la lectura del expediente se audita, aunque sea un GET', () => {
    expect(Reflect.getMetadata(CLAVE_AUDITAR, leer)).toBe('expediente.leer');
  });

  it('la acción se nombra: sin nombre, la bitácora guarda uno derivado de la clase', () => {
    // `@Auditar()` sin argumento vale `true` y el interceptor inventa
    // «expediente.del», que no dice nada a quien lea la bitácora dentro de un
    // año. El nombre es parte de la prueba, no un detalle.
    const accion = Reflect.getMetadata(CLAVE_AUDITAR, leer);
    expect(typeof accion).toBe('string');
    expect(accion).not.toBe(true);
  });

  it('OPERADOR y RECEPCION siguen fuera; el TUTOR sigue dentro', () => {
    // El guard recorta por rol y el servicio decide a QUÉ niño. Si esta lista
    // se ensancha por descuido, un operador de caseta pasa a poder leer las
    // calificaciones y la deuda de un menor.
    const roles: string[] = Reflect.getMetadata(CLAVE_ROLES, ExpedienteController);
    expect([...roles].sort()).toEqual(
      ['ADMIN', 'DIRECTOR', 'DOCENTE', 'SUPER_ADMIN', 'TUTOR'].sort(),
    );
    expect(roles).not.toContain('OPERADOR');
    expect(roles).not.toContain('RECEPCION');
  });
});
