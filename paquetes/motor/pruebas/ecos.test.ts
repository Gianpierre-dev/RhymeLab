import { describe, expect, it } from 'vitest';
import { analizarLetra } from '../src/index';

interface EcoLeido {
  verso: number;
  texto: string;
  idEco: number;
  consonantes: string;
}

function ecosDe(texto: string): EcoLeido[] {
  return analizarLetra(texto).versos.flatMap(({ indice, ecos }) =>
    ecos.map(({ inicio, fin, idEco, consonantes }) => ({
      verso: indice,
      texto: texto.slice(inicio, fin),
      idEco,
      consonantes,
    })),
  );
}

describe('ecos de consonantes', () => {
  it('une una palabra con las dos vecinas que repiten sus consonantes en otro orden', () => {
    expect(ecosDe('trabajo pesado el atravesar\ntras haber besado')).toEqual([
      { verso: 0, texto: 'atravesar', idEco: 1, consonantes: 't-r-b-s-r' },
      { verso: 1, texto: 'tras haber', idEco: 1, consonantes: 't-r-s-b-r' },
    ]);
  });

  it('los detecta dentro de un mismo verso', () => {
    expect(ecosDe('atravesar tras haber').map(({ texto, idEco }) => [texto, idEco])).toEqual([
      ['atravesar', 1],
      ['tras haber', 1],
    ]);
  });

  it('trata igual la r suave y la fuerte', () => {
    expect(ecosDe('carretas\ncartas').map(({ texto }) => texto)).toEqual(['carretas', 'cartas']);
  });

  it('salta las líneas vacías al medir la distancia', () => {
    expect(ecosDe('atravesar\n\ntras haber')).toHaveLength(2);
  });

  it.each<[caso: string, texto: string]>([
    ['la misma palabra repetida', 'atravesar\natravesar'],
    ['fragmentos que comparten una palabra', 'voy a atravesar\nel atravesar'],
    ['menos de cuatro consonantes en común', 'casa blanca\nmesa manca'],
    ['consonantes en común que son pocas frente al total', 'trabajo pesado\natravesar'],
    ['versos que no son vecinos', 'atravesar\nla luna\ntras haber'],
  ])('no marca %s', (_caso, texto) => {
    expect(ecosDe(texto)).toEqual([]);
  });

  it('numera los ecos por orden de aparición y deja sin ecos los versos que no tienen', () => {
    const texto = 'atravesar\ntras haber\n\nla luna\ncarretas\ncartas';
    const { versos } = analizarLetra(texto);
    expect(versos[3]?.ecos).toEqual([]);
    expect(ecosDe(texto).map(({ texto: palabra, idEco }) => [palabra, idEco])).toEqual([
      ['atravesar', 1],
      ['tras haber', 1],
      ['carretas', 2],
      ['cartas', 2],
    ]);
  });
});
