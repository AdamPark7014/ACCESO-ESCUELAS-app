import { patronDeBusqueda, plegarAcentos } from './busqueda';

/** La contrabarra, escrita así para que no se pierda al copiar el archivo. */
const BARRA = String.fromCharCode(92);

describe('buscar nombres mexicanos', () => {
  it('«martinez» tiene que encontrar a los Martínez', () => {
    // Era el fallo: `contains` + `insensitive` ignora mayúsculas y NO acentos,
    // y 165 de los 202 alumnos del sembrado llevan acento o eñe.
    expect(plegarAcentos('Martínez')).toBe('martinez');
  });

  it('la eñe no desaparece, se vuelve ene', () => {
    // Con un mapa descuadrado `translate` BORRA el carácter sobrante: «Peña»
    // salía «pea» y quien buscara «pena» no encontraba a nadie.
    expect(plegarAcentos('Peña')).toBe('pena');
    expect(plegarAcentos('Ñuño')).toBe('nuno');
  });

  it('entra lo pegado desde otro sitio, con la tilde suelta', () => {
    // El mismo nombre en NFD: «i» seguida del acento como carácter aparte.
    // Es lo que producen algunos teclados y casi todos los copiar-y-pegar.
    const enNfd = 'Marti' + String.fromCharCode(0x0301) + 'nez';
    expect(enNfd).not.toBe('Martínez');
    expect(plegarAcentos(enNfd)).toBe('martinez');
  });

  it('la diéresis cuenta: «pingüino» se busca como «pinguino»', () => {
    expect(plegarAcentos('Pingüino')).toBe('pinguino');
  });

  it('el comodín que teclea el usuario queda neutralizado', () => {
    // Sin escapar, buscar «100%» devolvía el padrón entero, y «a_b» casaba
    // con cualquier letra en medio.
    expect(patronDeBusqueda('100%')).toBe('%100' + BARRA + '%%');
    expect(patronDeBusqueda('a_b')).toBe('%a' + BARRA + '_b%');
    expect(patronDeBusqueda(BARRA)).toBe('%' + BARRA + BARRA + '%');
  });

  it('un texto normal sale entre comodines y nada más', () => {
    expect(patronDeBusqueda('Sofía')).toBe('%sofia%');
  });

  it('sin texto no revienta', () => {
    expect(plegarAcentos('')).toBe('');
    expect(patronDeBusqueda('')).toBe('%%');
  });
});
