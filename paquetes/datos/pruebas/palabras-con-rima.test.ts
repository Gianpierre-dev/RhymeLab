import { crearDiccionarioCompacto } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { leerDatosIngles } from '../src/archivos';
import { codificarDiccionario } from '../src/codificacion';
import { expandirConAfijos, leerAfijos } from '../src/lexico-espanol';
import {
  escribirCsv,
  filasDelEspanol,
  filasDelIngles,
  palabrasDelDiccionario,
  type FilaDeRima,
} from '../src/palabras-con-rima';

const REGLAS = leerAfijos(`
PFX p Y 1
PFX p 0 re .
SFX R Y 2
SFX R r s [ae]r
SFX R ar o ar
SFX S Y 2
SFX S 0 s [aeiou]
SFX S 0 es [lr]
SFX À Y 1
SFX À 0 la r
`);

const DICCIONARIO = `9
frágil/S
ágil/S
cantar/RÀp
canto/S
show/S
Lima
km
y
etc.
`;

const EN_ESPANOL = filasDelEspanol(DICCIONARIO, REGLAS);
const DATOS = leerDatosIngles();
const EN_INGLES = filasDelIngles(DATOS);

function buscar(filas: readonly FilaDeRima[], palabra: string): FilaDeRima {
  const [fila, ...repetidas] = filas.filter((candidata) => candidata.palabra === palabra);
  if (fila === undefined || repetidas.length > 0) {
    throw new Error(`«${palabra}» no está una sola vez`);
  }
  return fila;
}

describe('expansión con el origen de cada forma', () => {
  it('indica las banderas aplicadas, en orden', () => {
    const formas = [...expandirConAfijos('cantar/RÀp', REGLAS)];
    expect(formas).toContainEqual({ forma: 'cantar', banderas: [] });
    expect(formas).toContainEqual({ forma: 'canto', banderas: ['R'] });
    expect(formas).toContainEqual({ forma: 'recanto', banderas: ['R', 'p'] });
    expect(formas).toContainEqual({ forma: 'cantarla', banderas: ['À'] });
  });
});

describe('filas del español', () => {
  it('cada palabra lleva sus claves y sus sílabas', () => {
    expect(buscar(EN_ESPANOL, 'frágil')).toMatchObject({
      idioma: 'espanol',
      silabas: 2,
      claveConsonante: 'A-i:ajil',
      claveAsonante: 'A-i',
    });
    expect(buscar(EN_ESPANOL, 'ágil').claveConsonante).toBe('A-i:ajil');
    expect(buscar(EN_ESPANOL, 'frágiles').silabas).toBe(3);
  });

  it('omite nombres propios, abreviaturas, letras sueltas y grafías que se leen en inglés', () => {
    const palabras = new Set(EN_ESPANOL.map(({ palabra }) => palabra));
    for (const omitida of ['lima', 'Lima', 'km', 'y', 'etc.', 'etc', 'show', 'shows']) {
      expect(palabras.has(omitida), omitida).toBe(false);
    }
  });

  it('una forma que sale de varias entradas aparece una vez, con su frecuencia mayor', () => {
    // «canto» es una entrada propia y también una conjugación de «cantar».
    expect(buscar(EN_ESPANOL, 'canto').frecuencia).toBeGreaterThan(
      buscar(EN_ESPANOL, 'cantas').frecuencia,
    );
  });

  it('ordena entradas y plurales, después conjugaciones, después derivados', () => {
    const [entrada, conjugada, conPronombre, conPrefijo] = [
      'frágiles',
      'cantas',
      'cantarla',
      'recanto',
    ].map((palabra) => buscar(EN_ESPANOL, palabra).frecuencia);
    expect(entrada).toBeGreaterThan(conjugada ?? Infinity);
    expect(conjugada).toBeGreaterThan(conPronombre ?? Infinity);
    expect(conjugada).toBeGreaterThan(conPrefijo ?? Infinity);
  });
});

describe('filas del inglés', () => {
  it('usa la pronunciación del diccionario, también en las palabras ambiguas', () => {
    expect(buscar(EN_INGLES, 'flow')).toMatchObject({
      idioma: 'ingles',
      silabas: 1,
      claveConsonante: 'O:ou',
      claveAsonante: 'O',
    });
    expect(buscar(EN_INGLES, 'show').claveConsonante).toBe('O:ou');
    expect(buscar(EN_INGLES, 'come').claveConsonante).toBe('A:am');
    expect(buscar(EN_INGLES, "don't").silabas).toBe(1);
  });

  it('incluye el diccionario completo', () => {
    expect(EN_INGLES).toHaveLength(palabrasDelDiccionario(DATOS).length);
    expect(EN_INGLES.length).toBeGreaterThan(120_000);
  });

  it('una palabra con familia va antes que un apellido y que una forma con apóstrofo', () => {
    const show = buscar(EN_INGLES, 'show').frecuencia;
    expect(show).toBeGreaterThan(buscar(EN_INGLES, 'thoreau').frecuencia);
    expect(show).toBeGreaterThan(buscar(EN_INGLES, "show's").frecuencia);
    // Con más derivados va antes, aunque sea más larga.
    expect(show).toBeGreaterThan(buscar(EN_INGLES, 'toe').frecuencia);
  });
});

describe('archivo de carga', () => {
  it('tiene una cabecera y una línea por fila', () => {
    const datos = codificarDiccionario([
      {
        palabra: 'flow',
        clase: 'soloInglesa',
        silabas: [{ fonemas: 'flou', nucleo: 'o', tonica: true, letras: 4 }],
      },
    ]);
    expect(crearDiccionarioCompacto(datos).buscar('flow')).toBeDefined();
    const [fila] = filasDelIngles(datos);
    expect(escribirCsv(filasDelIngles(datos))).toBe(
      'palabra,idioma,silabas,clave_consonante,clave_asonante,frecuencia\n' +
        `flow,ingles,1,O:ou,O,${fila?.frecuencia}\n`,
    );
  });

  it('ningún campo necesita comillas', () => {
    const conSeparador = [...EN_ESPANOL, ...EN_INGLES].filter((fila) =>
      Object.values(fila).some((valor) => /[",\s\\]/.test(String(valor))),
    );
    expect(conSeparador).toEqual([]);
  });
});
