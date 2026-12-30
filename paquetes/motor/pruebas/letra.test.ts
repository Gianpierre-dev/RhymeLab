import { describe, expect, it } from 'vitest';
import {
  analizarLetra,
  analizarVerso,
  crearAnalizador,
  PERFILES,
  type DiccionarioPronunciacion,
} from '../src/index';
import { INGLES } from './ayudas';

function versosDe(texto: string): string[] {
  return analizarLetra(texto).versos.map(({ inicio, fin }) => texto.slice(inicio, fin));
}

/** Diccionario que anota cada consulta: revela qué versos se volvieron a leer. */
function crearDiccionarioEspia(): { diccionario: DiccionarioPronunciacion; consultas: string[] } {
  const consultas: string[] = [];
  const buscar = (palabra: string) => {
    consultas.push(palabra);
    return INGLES.buscar(palabra);
  };
  return { diccionario: { buscar }, consultas };
}

describe('líneas de la letra', () => {
  it.each<[texto: string, versos: string[]]>([
    ['', ['']],
    ['una casa', ['una casa']],
    ['una casa\nun pan', ['una casa', 'un pan']],
    ['una casa\r\nun pan', ['una casa', 'un pan']],
    ['una casa\n\n  \nun pan\n', ['una casa', '', '  ', 'un pan', '']],
    ['a\r\n\r\nb\nc', ['a', '', 'b', 'c']],
  ])('%j → %j', (texto, esperado) => {
    expect(versosDe(texto)).toEqual(esperado);
  });

  it('numera las líneas desde 0 y deja las vacías sin sílabas ni tramos', () => {
    const { versos } = analizarLetra('una casa\n\nun pan');
    expect(versos.map(({ indice }) => indice)).toEqual([0, 1, 2]);
    expect(versos[1]).toEqual({
      indice: 1,
      inicio: 9,
      fin: 9,
      silabasGramaticales: 0,
      silabasMetricas: 0,
      silabas: [],
      tramos: [],
      ecos: [],
      calcos: [],
    });
  });
});

describe('fonética de cada verso', () => {
  const texto = '🔥 tu alma\r\ncanción con flow 24/7\r\n¿ñandú?';

  it('coincide con analizarVerso, desplazada al lugar del verso', () => {
    const opciones = { diccionarioIngles: INGLES, perfil: PERFILES.castellano };
    const { versos } = analizarLetra(texto, opciones);
    expect(versos).toHaveLength(3);
    for (const verso of versos) {
      const suelto = analizarVerso(texto.slice(verso.inicio, verso.fin), opciones);
      expect(verso.silabasGramaticales).toBe(suelto.silabasGramaticales);
      expect(verso.silabasMetricas).toBe(suelto.silabasMetricas);
      expect(verso.silabas).toEqual(
        suelto.silabas.map((silaba) => ({
          ...silaba,
          inicio: silaba.inicio + verso.inicio,
          fin: silaba.fin + verso.inicio,
        })),
      );
    }
  });

  it('usa el perfil latino si no se indica otro', () => {
    expect(analizarLetra('zapato')).toEqual(analizarLetra('zapato', { perfil: PERFILES.latino }));
  });

  it('los acentos forzados se indican sobre el texto completo', () => {
    const letra = 'casa\r\ncasa';
    const { versos } = analizarLetra(letra, { acentosForzados: [{ inicio: 6, fin: 10, tonica: 1 }] });
    expect(versos.map(({ silabas }) => silabas.map(({ tonica }) => tonica))).toEqual([
      [true, false],
      [false, true],
    ]);
  });
});

describe('caché de crearAnalizador', () => {
  it('solo vuelve a leer los versos que cambian', () => {
    const { diccionario, consultas } = crearDiccionarioEspia();
    const analizar = crearAnalizador();
    analizar('una casa\nun pan', { diccionarioIngles: diccionario });
    expect(consultas).toEqual(['una', 'casa', 'un', 'pan']);

    consultas.length = 0;
    const editada = '\nuna casa\nun gran pan';
    const { versos } = analizar(editada, { diccionarioIngles: diccionario });
    expect(consultas).toEqual(['un', 'gran', 'pan']);
    expect(versos).toEqual(analizarLetra(editada, { diccionarioIngles: diccionario }).versos);
  });

  it('un verso repetido en la misma letra se lee una sola vez', () => {
    const { diccionario, consultas } = crearDiccionarioEspia();
    analizarLetra('una casa\nuna casa', { diccionarioIngles: diccionario });
    expect(consultas).toEqual(['una', 'casa']);
  });

  it('analizarLetra no conserva nada entre llamadas', () => {
    const { diccionario, consultas } = crearDiccionarioEspia();
    analizarLetra('casa', { diccionarioIngles: diccionario });
    analizarLetra('casa', { diccionarioIngles: diccionario });
    expect(consultas).toEqual(['casa', 'casa']);
  });

  it('distingue las opciones que afectan a la fonética', () => {
    const analizar = crearAnalizador();
    const texto = 'cash\ncansado';
    const acentosForzados = [{ inicio: 5, fin: 12, tonica: 0 }];
    for (const opciones of [
      {},
      { perfil: PERFILES.caribeno },
      { diccionarioIngles: INGLES },
      { acentosForzados },
      { acentosForzados: [{ inicio: 5, fin: 12, tonica: null }] },
      {},
    ]) {
      expect(analizar(texto, opciones)).toEqual(analizarLetra(texto, opciones));
    }
  });

  it('modificar un resultado no altera los siguientes', () => {
    const analizar = crearAnalizador();
    const primera = analizar('una casa').versos[0]?.silabas[0];
    if (primera !== undefined) primera.fonemas = 'modificado';
    expect(analizar('una casa')).toEqual(analizarLetra('una casa'));
  });
});
