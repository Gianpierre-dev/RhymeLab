import { describe, expect, it } from 'vitest';
import { analizarVerso } from '../src/index';
import { palabrasEnEspanol, palabrasEnIngles } from '../src/numeros';
import { INGLES, lecturasCon, metricaCon } from './ayudas';

const CON_INGLES = { diccionarioIngles: INGLES };

describe('números en palabras', () => {
  it.each([
    ['0', 'cero'],
    ['1', 'uno'],
    ['16', 'dieciséis'],
    ['21', 'veintiuno'],
    ['24', 'veinticuatro'],
    ['30', 'treinta'],
    ['31', 'treinta y uno'],
    ['100', 'cien'],
    ['101', 'ciento uno'],
    ['555', 'quinientos cincuenta y cinco'],
    ['1000', 'mil'],
    ['1994', 'mil novecientos noventa y cuatro'],
    ['2026', 'dos mil veintiséis'],
    ['21000', 'veintiún mil'],
    ['31000', 'treinta y un mil'],
    ['100000', 'cien mil'],
    ['1000000', 'un millón'],
    ['2000001', 'dos millones uno'],
    ['1000000000', 'mil millones'],
    [
      '999999999999',
      'novecientos noventa y nueve mil novecientos noventa y nueve millones ' +
        'novecientos noventa y nueve mil novecientos noventa y nueve',
    ],
    // ceros a la izquierda o más de doce cifras: cifra por cifra
    ['007', 'cero cero siete'],
    ['1234567890123', 'uno dos tres cuatro cinco seis siete ocho nueve cero uno dos tres'],
  ])('%s en español → %s', (digitos, esperado) => {
    expect(palabrasEnEspanol(digitos).join(' ')).toBe(esperado);
  });

  it.each([
    ['0', 'zero'],
    ['13', 'thirteen'],
    ['24', 'twenty four'],
    ['100', 'one hundred'],
    ['1994', 'one thousand nine hundred ninety four'],
    ['1000000', 'one million'],
    ['2000000000', 'two billion'],
    ['007', 'zero zero seven'],
  ])('%s en inglés → %s', (digitos, esperado) => {
    expect(palabrasEnIngles(digitos).join(' ')).toBe(esperado);
  });
});

describe('números dentro del verso', () => {
  it.each([
    ['24', ['bein-ti-kua-tro/numero']],
    ['tengo 24 años', ['ten-go/espanol', 'bein-ti-kua-tro/numero', 'a-ños/espanol']],
    // los separadores cortan
    ['24/7', ['bein-ti-kua-tro/numero', 'sie-te/numero']],
    ['1.000', ['u-no/numero', 'se-ro-se-ro-se-ro/numero']],
    // en inglés, si todas sus vecinas inmediatas son solo inglesas
    ['24 hours', ['tuen-ti-for/numero', 'au-ers/ingles']],
    ['the 24 hours', ['de/ingles', 'tuen-ti-for/numero', 'au-ers/ingles']],
    ['las 24 hours', ['las/espanol', 'bein-ti-kua-tro/numero', 'au-ers/ingles']],
    // letras y cifras pegadas
    ['MP3', ['e-me-pe/sigla', 'tres/numero']],
  ])('%s → %j', (verso, esperado) => {
    expect(lecturasCon(verso, CON_INGLES)).toEqual(esperado);
  });

  it('se lee en español si falta alguna de sus palabras en el diccionario de inglés', () => {
    expect(lecturasCon('13 hours', CON_INGLES)[0]).toBe('tre-se/numero');
  });

  it('todas sus sílabas comparten el rango del número', () => {
    const [, numero] = analizarVerso('son 1994', CON_INGLES).palabras;
    expect(numero).toMatchObject({ inicio: 4, fin: 8 });
    for (const silaba of numero?.silabas ?? []) {
      expect(silaba).toMatchObject({ inicio: 4, fin: 8, lectura: 'numero' });
    }
  });

  it('conserva los acentos de sus palabras y deja átona la conjunción', () => {
    const tonicas = analizarVerso('32', CON_INGLES)
      .silabas.filter(({ tonica }) => tonica)
      .map(({ fonemas }) => fonemas);
    expect(tonicas).toEqual(['trein', 'dos']);
  });

  it.each([
    // es una palabra más: se une con sus vecinas y no bloquea la sinalefa
    ['la 1', '3/2'],
    ['24 horas', '6/5'],
    ['tengo 2 alas', '5/5'],
    // «treinta y uno»: la conjunción entre vocales produce una sola reducción
    ['31', '5/4'],
  ])('"%s" → %s', (verso, esperado) => {
    expect(metricaCon(verso, CON_INGLES)).toBe(esperado);
  });
});
