import { describe, expect, it } from 'vitest';
import { analizarVerso } from '../src/index';
import { INGLES, lecturasCon, tonicasDe } from './ayudas';

const CON_INGLES = { diccionarioIngles: INGLES };

describe('siglas', () => {
  it.each([
    // silabeables como español
    ['ONU', 'o-nu/sigla'],
    ['OVNI', 'ob-ni/sigla'],
    ['OTAN', 'o-tan/sigla'],
    ['SUNAT', 'su-nat/sigla'],
    // con nombres de letras
    ['DNI', 'de-e-ne-i/sigla'],
    ['ONG', 'o-e-ne-je/sigla'],
    ['USB', 'u-e-se-be/sigla'],
    ['VIH', 'u-be-i-a-che/sigla'],
    ['TV', 'te-u-be/sigla'],
    ['WC', 'u-be-do-ble-se/sigla'],
    // leídas en inglés
    ['MC', 'em-si/sigla'],
    ['DJ', 'di-yei/sigla'],
    ['OG', 'ou-yi/sigla'],
    ['VIP', 'bi-ai-pi/sigla'],
    ['LA', 'el-ei/sigla'],
    ['NY', 'en-uai/sigla'],
  ])('%s → %s', (texto, esperado) => {
    expect(lecturasCon(texto, CON_INGLES)).toEqual([esperado]);
  });

  it.each([
    // está en el diccionario
    ['CASH', 'kach/ingles'],
    // no está toda en mayúsculas
    ['Dni', 'dni/espanol'],
    ['mc', 'mik/ingles'],
    // más de cinco letras
    ['UNESCO', 'u-nes-ko/espanol'],
  ])('%s no se lee como sigla', (texto, esperado) => {
    expect(lecturasCon(texto, CON_INGLES)).toEqual([esperado]);
  });

  it('LA es la ciudad en un verso normal y el artículo en uno escrito en mayúsculas', () => {
    expect(lecturasCon('vivo en LA', CON_INGLES).at(-1)).toBe('el-ei/sigla');
    expect(lecturasCon('LA CALLE', CON_INGLES)[0]).toBe('la/espanol');
    expect(lecturasCon('EL DJ', CON_INGLES)[1]).toBe('di-yei/sigla');
  });

  it('una palabra átona escrita en mayúsculas sigue siendo átona', () => {
    expect(tonicasDe('VIVO CON MIEDO', CON_INGLES)).toEqual(['VI', 'MIE']);
  });

  it('la primera sílaba de cada nombre de letra lleva la letra; las demás, un rango vacío', () => {
    const texto = 'mi DNI';
    const [, sigla] = analizarVerso(texto, CON_INGLES).palabras;
    const fragmentos = sigla?.silabas.map(({ inicio, fin }) => texto.slice(inicio, fin));
    expect(fragmentos).toEqual(['D', 'N', '', 'I']);
  });
});
