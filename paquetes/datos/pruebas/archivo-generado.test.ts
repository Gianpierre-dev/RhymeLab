import {
  analizarVerso,
  crearDiccionarioCompacto,
  FORMATO_COMPACTO,
  nucleoDeFonemas,
} from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { leerDatosIngles } from '../src/archivos';
import { describirSilabas } from './ayudas';

const DATOS = leerDatosIngles();
const DICCIONARIO = crearDiccionarioCompacto(DATOS);
const PALABRAS = DATOS.texto
  .trimEnd()
  .split('\n')
  .map((linea) => /^[^:~]+/.exec(linea)?.[0] ?? '');
const FONEMAS_DEL_MOTOR = /^(?:ch|[aeioubdfgjklmnprsty])+$/;

function leer(texto: string): string[] {
  return analizarVerso(texto, { diccionarioIngles: DICCIONARIO }).palabras.map(
    ({ silabas }) =>
      `${silabas.map(({ fonemas }) => fonemas).join('-')}/${silabas[0]?.lectura ?? ''}`,
  );
}

describe('archivo generado', () => {
  it('cubre CMU completo, en orden y sin repetir', () => {
    expect(PALABRAS.length).toBeGreaterThan(120_000);
    const desordenada = PALABRAS.find((palabra, i) => i > 0 && palabra <= (PALABRAS[i - 1] ?? ''));
    expect(desordenada).toBeUndefined();
    expect(DATOS.indice).toHaveLength(
      Math.ceil(PALABRAS.length / FORMATO_COMPACTO.lineasPorBloque),
    );
  });

  it('las letras de las sílabas de cada entrada reconstruyen la palabra', () => {
    const incoherentes = PALABRAS.filter((palabra) => {
      const silabas = DICCIONARIO.buscar(palabra)?.silabas ?? [];
      let reconstruida = '';
      for (const { letras } of silabas) {
        if (letras < 1) return true;
        reconstruida += palabra.slice(reconstruida.length, reconstruida.length + letras);
      }
      const suma = silabas.reduce((total, { letras }) => total + letras, 0);
      return reconstruida !== palabra || suma !== palabra.length;
    });
    expect(incoherentes).toEqual([]);
  });

  it('cada sílaba usa el alfabeto del motor y cada palabra tiene una tónica', () => {
    const invalidas = PALABRAS.filter((palabra) => {
      const silabas = DICCIONARIO.buscar(palabra)?.silabas ?? [];
      const validas = silabas.every(
        ({ fonemas, nucleo }) =>
          FONEMAS_DEL_MOTOR.test(fonemas) && nucleo === nucleoDeFonemas(fonemas),
      );
      return !validas || !silabas.some(({ tonica }) => tonica);
    });
    expect(invalidas).toEqual([]);
  });

  it.each([
    ['freestyle', "free='fri style='stail"],
    ['level', "le='le vel=bel"],
    ['flow', "flow='flou"],
    ['beat', "beat='bit"],
    ['cash', "cash='kach"],
  ])('%s → %s', (palabra, esperado) => {
    expect(describirSilabas(palabra, DICCIONARIO.buscar(palabra)?.silabas)).toBe(esperado);
  });

  it.each(['come', 'me', 'son', 'real', 'once', 'sin', 'dime', 'kilo', 'club', 'solo'])(
    '%s es ambigua',
    (palabra) => {
      expect(DICCIONARIO.buscar(palabra)?.clase).toBe('ambigua');
    },
  );

  it.each(['on', 'flow', 'show', 'beat', 'cash', 'rock', 'love', 'home', 'money', "don't"])(
    '%s es solo inglesa',
    (palabra) => {
      expect(DICCIONARIO.buscar(palabra)?.clase).toBe('soloInglesa');
    },
  );
});

describe('el motor con el diccionario generado', () => {
  it.each([
    ['come on', ['kam/ingles', 'an/ingles']],
    ['come pan', ['ko-me/espanol', 'pan/espanol']],
    ['corazon', ['ko-ra-son/espanol']],
    ['mi corazon late', ['mi/espanol', 'ko-ra-son/espanol', 'la-te/espanol']],
    ['el flow',['el/espanol', 'flou/ingles']],
    ['king del beat', ['kin/ingles', 'del/espanol', 'bit/ingles']],
    ['flow y cash',['flou/ingles', 'i/espanol', 'kach/ingles']],
    ['ONU, OVNI y DNI', ['o-nu/sigla', 'ob-ni/sigla', 'i/espanol', 'de-e-ne-i/sigla']],
    [
      'MC DJ OG VIP LA NY',
      [
        ...['em-si/sigla', 'di-yei/sigla', 'ou-yi/sigla'],
        ...['bi-ai-pi/sigla', 'el-ei/sigla', 'en-uai/sigla'],
      ],
    ],
    ['24/7', ['bein-ti-kua-tro/numero', 'sie-te/numero']],
    ['24 hours', ['tuen-ti-for/numero', 'au-ers/ingles']],
  ])('%s → %j', (verso, esperado) => {
    expect(leer(verso)).toEqual(esperado);
  });

  it('tiene todas las palabras de los números en inglés', () => {
    for (const numero of ['13', '15', '20', '37', '999999999999', '11', '12', '1000000', '0']) {
      const [leido] = analizarVerso(`${numero} hours`, { diccionarioIngles: DICCIONARIO }).palabras;
      const enEspanol = analizarVerso(numero, { diccionarioIngles: DICCIONARIO }).silabas;
      expect(leido?.silabas).not.toEqual(enEspanol);
    }
  });
});
