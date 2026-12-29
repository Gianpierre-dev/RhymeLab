import { describe, expect, it } from 'vitest';
import { PERFILES, type AcentoForzado, type OpcionesVerso } from '../src/index';
import { INGLES, tonicasDe } from './ayudas';

/** Acento sobre la primera aparición de `palabra` en el texto. */
function acentoEn(texto: string, palabra: string, tonica: number | null): AcentoForzado {
  const inicio = texto.indexOf(palabra);
  return { inicio, fin: inicio + palabra.length, tonica };
}

function tonicasCon(
  texto: string,
  palabra: string,
  tonica: number | null,
  opciones: OpcionesVerso = {},
): string[] {
  return tonicasDe(texto, { ...opciones, acentosForzados: [acentoEn(texto, palabra, tonica)] });
}

describe('acentos forzados', () => {
  it.each<[regla: string, verso: string, palabra: string, tonica: number | null, string[]]>([
    ['gana sobre las reglas ortográficas', 'camino solo', 'camino', 0, ['ca', 'so']],
    ['gana sobre la tilde', 'canción triste', 'canción', 0, ['can', 'tris']],
    ['da acento a una palabra átona', 'la casa', 'la', 0, ['la', 'ca']],
    ['quita el acento a una palabra', 'casa verde', 'casa', null, ['ver']],
    ['quita el acento a la última del verso', 'casa verde', 'verde', null, ['ca']],
    ['deja una sola tónica en un adverbio', 'lentamente voy', 'lentamente', 2, ['men', 'voy']],
  ])('%s', (_regla, verso, palabra, tonica, esperado) => {
    expect(tonicasCon(verso, palabra, tonica)).toEqual(esperado);
  });

  it('solo cambia la palabra indicada, no sus repeticiones', () => {
    expect(tonicasCon('casa casa', 'casa', 1)).toEqual(['sa', 'ca']);
  });

  it('llega a las palabras en inglés, las siglas y los números', () => {
    const conIngles = { diccionarioIngles: INGLES };
    expect(tonicasCon('freestyle flow', 'freestyle', 1, conIngles)).toEqual(['style', 'flow']);
    expect(tonicasCon('MC pan', 'MC', 1)).toEqual(['C', 'pan']);
    // Las sílabas de un número se cuentan seguidas, aunque se lea con varias palabras.
    const texto = '31 pan';
    const opciones = { acentosForzados: [acentoEn(texto, '31', 3)] };
    expect(tonicasDe(texto, opciones)).toEqual(['31', 'pan']);
  });

  it('cuenta las sílabas tal como quedan con el perfil', () => {
    expect(tonicasCon('cansado hoy', 'cansado', 0, { perfil: PERFILES.caribeno })).toEqual([
      'can',
      'hoy',
    ]);
  });

  it.each<[motivo: string, AcentoForzado]>([
    ['el rango no es el de una palabra', { inicio: 0, fin: 3, tonica: 0 }],
    ['la sílaba no existe', { inicio: 0, fin: 6, tonica: 9 }],
  ])('se ignora si %s', (_motivo, acento) => {
    expect(tonicasDe('camino solo', { acentosForzados: [acento] })).toEqual(['mi', 'so']);
  });
});
