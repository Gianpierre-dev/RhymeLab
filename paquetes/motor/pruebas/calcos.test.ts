import { describe, expect, it } from 'vitest';
import { analizarLetra } from '../src/index';

type CalcoLeido = [verso: number, texto: string, idCalco: number, sonido: string];

function calcosDe(texto: string): CalcoLeido[] {
  return analizarLetra(texto).versos.flatMap(({ indice, calcos }) =>
    calcos.map(
      ({ inicio, fin, idCalco, sonido }): CalcoLeido => [
        indice,
        texto.slice(inicio, fin),
        idCalco,
        sonido,
      ],
    ),
  );
}

describe('calcos de sonido', () => {
  it('une el mismo sonido repartido en otras palabras', () => {
    expect(calcosDe('en este medio\nse me dio')).toEqual([
      [0, 'medio', 1, 'medio'],
      [1, 'me dio', 1, 'medio'],
    ]);
  });

  it('encuentra un sonido que reaparece en mitad de otra palabra', () => {
    expect(calcosDe('el atravesar\nhaber besado')).toEqual([
      [0, 'vesar', 1, 'besa'],
      [1, 'besa', 1, 'besa'],
    ]);
  });

  it('no mira dónde cae el acento', () => {
    expect(calcosDe('mi hábitat\nhabitar')).toEqual([
      [0, 'hábitat', 1, 'abita'],
      [1, 'habitar', 1, 'abita'],
    ]);
  });

  it('marca una palabra entera que está al final de otra', () => {
    expect(calcosDe('mis ojos\nlos enojos')).toEqual([
      [0, 'ojos', 1, 'ojos'],
      [1, 'nojos', 1, 'ojos'],
    ]);
  });

  it('marca también la sílaba final que el sonido deja a medias', () => {
    expect(calcosDe('me comedí\nentre comedias')).toEqual([
      [0, 'comedí', 1, 'komedi'],
      [1, 'comedias', 1, 'komedi'],
    ]);
  });

  it('los detecta dentro de un mismo verso', () => {
    expect(calcosDe('este medio se me dio').map(([verso, texto]) => [verso, texto])).toEqual([
      [0, 'medio'],
      [0, 'me dio'],
    ]);
  });

  it('salta las líneas vacías al medir la distancia', () => {
    expect(calcosDe('en este medio\n\nse me dio')).toHaveLength(2);
  });

  it.each<[caso: string, texto: string]>([
    ['el final común de dos palabras, que ya es rima', 'caminando\ncantando'],
    ['las mismas palabras repetidas', 'con la mano sana\nsin la mano sola'],
    ['menos de cuatro sonidos en común', 'la casa\nel caso'],
    ['un sonido que de un lado no lleva acento', 'para ti\nme ampara'],
    ['versos que no son vecinos', 'en este medio\nla luna\nse me dio'],
  ])('no marca %s', (_caso, texto) => {
    expect(calcosDe(texto)).toEqual([]);
  });

  it('numera los calcos por orden de aparición y deja sin calcos los versos que no tienen', () => {
    const texto = 'en este medio\nse me dio\n\nla luna\nmis ojos\nlos enojos';
    expect(analizarLetra(texto).versos[3]?.calcos).toEqual([]);
    expect(calcosDe(texto).map(([, palabra, idCalco]) => [palabra, idCalco])).toEqual([
      ['medio', 1],
      ['me dio', 1],
      ['ojos', 2],
      ['nojos', 2],
    ]);
  });
});
