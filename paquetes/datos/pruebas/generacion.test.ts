import { crearDiccionarioCompacto, FORMATO_COMPACTO } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { leerCmudict } from '../src/cmudict';
import { codificarDiccionario, type EntradaGenerada } from '../src/codificacion';
import { construirDiccionario } from '../src/diccionario-ingles';
import {
  expandirEntrada,
  filtrarFormasDelEspanol,
  leerAfijos,
  tieneGrafiaExtranjera,
} from '../src/lexico-espanol';

const AFIJOS = `
SET UTF-8
PFX p Y 1
PFX p 0 re .
SFX R Y 2
SFX R er iste [^aeo]er
SFX R 0 á [aei]r
SFX S Y 3
SFX S 0 s [aeiou]
SFX S 0 es [lr]
SFX S z ces z
SFX D Y 1
SFX D er edor/S er
`;

const PALABRAS = `6
comer/RDp
con/
luz/S
real/
rock
Lima
`;

describe('lectura de cmudict', () => {
  it('usa la primera pronunciación y omite lo que el motor no consulta', () => {
    const { palabras, omitidas } = leerCmudict(
      [
        'a AH0',
        'a(2) EY1',
        'aalborg AO1 L B AO0 R G # place, danish',
        'b B IY1',
        "'cause K AH0 Z",
        "don't D OW1 N T",
        'x-ray EH1 K S R EY2',
        '',
      ].join('\n'),
    );
    expect(palabras).toEqual([
      { palabra: 'a', fonemas: ['AH0'] },
      { palabra: 'aalborg', fonemas: ['AO1', 'L', 'B', 'AO0', 'R', 'G'] },
      { palabra: "don't", fonemas: ['D', 'OW1', 'N', 'T'] },
    ]);
    expect(omitidas).toBe(3);
  });
});

describe('formas del español', () => {
  it('aplica sufijos, sufijos encadenados y prefijos', () => {
    const formas = [...expandirEntrada('comer/RDp', leerAfijos(AFIJOS))];
    expect(formas.sort()).toEqual(
      [
        ...['comer', 'comiste', 'comerá', 'comedor', 'comedores'],
        ...['recomer', 'recomiste', 'recomerá', 'recomedor', 'recomedores'],
      ].sort(),
    );
    expect([...expandirEntrada('luz/S', leerAfijos(AFIJOS))]).toEqual(['luz', 'luces']);
  });

  it.each(['show', 'rock', 'jazz', 'test', 'web', 'sexy', 'crack'])(
    '%s es un extranjerismo crudo',
    (forma) => {
      expect(tieneGrafiaExtranjera(forma)).toBe(true);
    },
  );

  it.each(['kilo', 'calle', 'perro', 'acción', 'innato', 'rey', 'club', 'robots', 'real'])(
    '%s tiene grafía del español',
    (forma) => {
      expect(tieneGrafiaExtranjera(forma)).toBe(false);
    },
  );

  it('cuenta también las formas del español escritas sin tilde', () => {
    const formas = filtrarFormasDelEspanol(
      new Set(['corazon', 'comera', 'nino', 'flow']),
      '3\ncorazón/S\ncomer/R\nniño/S\n',
      leerAfijos(AFIJOS),
    );
    // la «ñ» no es una letra con tilde
    expect([...formas].sort()).toEqual(['comera', 'corazon']);
  });

  it('marca como ambiguas solo las palabras que también son del español', () => {
    const { entradas, descartadas } = construirDiccionario({
      cmudict: [
        'flow F L OW1',
        'lima L AY1 M AH0',
        'mr M IH1 S T ER0',
        'real R IY1 L',
        'rock R AA1 K',
      ].join('\n'),
      palabrasDelEspanol: PALABRAS,
      afijosDelEspanol: AFIJOS,
    });
    expect(entradas.map(({ palabra, clase }) => [palabra, clase])).toEqual([
      ['flow', 'soloInglesa'],
      ['lima', 'ambigua'],
      ['real', 'ambigua'],
      ['rock', 'soloInglesa'],
    ]);
    expect(descartadas).toEqual(['mr']);
  });
});

describe('formato compacto', () => {
  /** Palabras `aaa`, `aab`…: bastantes para llenar varios bloques. */
  const palabras = Array.from({ length: FORMATO_COMPACTO.lineasPorBloque * 3 + 5 }, (_, n) =>
    [n / 676, n / 26, n].map((v) => String.fromCharCode(97 + (Math.floor(v) % 26))).join(''),
  );
  const entradas = palabras.map((palabra, n): EntradaGenerada => ({
    palabra,
    clase: n % 3 === 0 ? 'ambigua' : 'soloInglesa',
    silabas: [
      { fonemas: 'kui', nucleo: 'i', tonica: n % 2 === 0, letras: 1 },
      { fonemas: 'stail', nucleo: 'a', tonica: n % 2 === 1, letras: 2 },
    ],
  }));
  const datos = codificarDiccionario([...entradas].reverse());
  const diccionario = crearDiccionarioCompacto(datos);

  it('escribe una línea por palabra', () => {
    expect(datos.texto.split('\n')[0]).toBe("aaa~1'kui2stail");
    expect(datos.indice).toHaveLength(4);
  });

  it('devuelve lo que se codificó, en cualquier posición del bloque', () => {
    for (const { palabra, clase, silabas } of entradas) {
      expect(diccionario.buscar(palabra)).toEqual({ clase, silabas });
    }
  });

  it.each(['', 'a', 'aa', 'aaaa', "aa'a", 'abzz', 'zzz', 'ñu', 'aaa~', 'aab:'])(
    'no encuentra «%s»',
    (palabra) => {
      expect(diccionario.buscar(palabra)).toBeUndefined();
    },
  );

  it('un diccionario vacío no encuentra nada', () => {
    const vacio = crearDiccionarioCompacto(codificarDiccionario([]));
    expect(vacio.buscar('flow')).toBeUndefined();
  });

  it('cuenta más de nueve letras en una sílaba', () => {
    const larga = crearDiccionarioCompacto(
      codificarDiccionario([
        {
          palabra: 'strengthens',
          clase: 'soloInglesa',
          silabas: [{ fonemas: 'stren', nucleo: 'e', tonica: true, letras: 11 }],
        },
      ]),
    );
    expect(larga.buscar('strengthens')?.silabas[0]).toMatchObject({ letras: 11, fonemas: 'stren' });
  });
});
