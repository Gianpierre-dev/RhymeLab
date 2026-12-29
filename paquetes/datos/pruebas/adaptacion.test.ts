import { describe, expect, it } from 'vitest';
import { adaptarFonema, leerFonema } from '../src/arpabet';
import { silabearIngles } from '../src/silabas-ingles';
import { describirSilabas } from './ayudas';

describe('tabla ARPAbet → fonemas del motor', () => {
  it.each([
    ['AA1', 'a'],
    ['AE1', 'a'],
    ['AH1', 'a'],
    ['AH2', 'a'],
    ['EH1', 'e'],
    ['IH0', 'i'],
    ['IY1', 'i'],
    ['AO1', 'o'],
    ['UH1', 'u'],
    ['UW1', 'u'],
    ['AY1', 'ai'],
    ['EY1', 'ei'],
    ['OW1', 'ou'],
    ['AW1', 'au'],
    ['OY1', 'oi'],
    ['ER0', 'er'],
    ['TH', 't'],
    ['DH', 'd'],
    ['SH', 'ch'],
    ['CH', 'ch'],
    ['ZH', 'y'],
    ['JH', 'y'],
    ['Z', 's'],
    ['V', 'b'],
    ['HH', 'j'],
    ['NG', 'n'],
    ['W', 'u'],
    ['Y', 'y'],
    ['B', 'b'],
    ['D', 'd'],
    ['F', 'f'],
    ['G', 'g'],
    ['K', 'k'],
    ['L', 'l'],
    ['M', 'm'],
    ['N', 'n'],
    ['P', 'p'],
    ['R', 'r'],
    ['S', 's'],
    ['T', 't'],
  ])('%s → %s', (fonema, esperado) => {
    expect(adaptarFonema(leerFonema(fonema), 'x')).toBe(esperado);
  });

  it.each([
    ['e', 'e'],
    ['a', 'a'],
    ['io', 'o'],
    ['ou', 'o'],
    ['u', 'u'],
    ['y', 'i'],
    // sin vocal escrita
    ['', 'e'],
  ])('la vocal neutra átona escrita «%s» → %s', (letras, esperado) => {
    expect(adaptarFonema(leerFonema('AH0'), letras)).toBe(esperado);
  });

  it('rechaza un fonema que no existe', () => {
    expect(() => leerFonema('QQ1')).toThrow('QQ1');
  });
});

describe('sílabas con las letras que cubren', () => {
  it.each([
    ['freestyle', 'F R IY1 S T AY2 L', "free='fri style='stail"],
    ['level', 'L EH1 V AH0 L', "le='le vel=bel"],
    ['flow', 'F L OW1', "flow='flou"],
    ['beat', 'B IY1 T', "beat='bit"],
    // letras mudas y dígrafos
    ['knife', 'N AY1 F', "knife='naif"],
    ['night', 'N AY1 T', "night='nait"],
    ['island', 'AY1 L AH0 N D', "is='ai land=land"],
    // vocal neutra sin letra propia o con la «e» muda
    ['rhythm', 'R IH1 DH AH0 M', "rhy='ri thm=dem"],
    ['little', 'L IH1 T AH0 L', "li='li ttle=tel"],
    ['nation', 'N EY1 SH AH0 N', "na='nei tion=chon"],
    // una letra con dos sonidos nunca se parte
    ['exact', 'IH0 G Z AE1 K T', "e=i xact='gsakt"],
    ['explain', 'IH0 K S P L EY1 N', "ex=iks plain='plein"],
    ['one', 'W AH1 N', "one='uan"],
    ['queen', 'K W IY1 N', "queen='kuin"],
    // «s» más consonante solo abre sílaba tónica
    ['mistake', 'M IH0 S T EY1 K', "mis=mis take='teik"],
    ['monster', 'M AA1 N S T ER0', "mons='mans ter=ter"],
    // apóstrofos
    ["don't", 'D OW1 N T', "don't='dount"],
    // letra por letra
    ['usa', 'Y UW2 EH2 S EY1', "u='yu s='es a='ei"],
    ["dj's", 'D IY1 JH EY2 Z', "d='di j's='yeis"],
    // sin acento en CMU: lo lleva la primera
    ['the', 'DH AH0', "the='de"],
  ])('%s → %s', (palabra, fonemas, esperado) => {
    expect(describirSilabas(palabra, silabearIngles(palabra, fonemas.split(' ')))).toBe(esperado);
  });

  it.each([
    ['mr', 'M IH1 S T ER0'],
    ['aaa', 'T R IH2 P AH0 L EY1'],
    ['bmw', 'B IY2 EH2 M D AH1 B AH0 L Y UW0'],
  ])('descarta %s: su escritura no explica su sonido', (palabra, fonemas) => {
    expect(silabearIngles(palabra, fonemas.split(' '))).toBeNull();
  });
});
