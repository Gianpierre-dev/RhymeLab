import type { Cambio, DatosDeAjuste, DatosDeLibreta } from '@rhymelab/contratos';
import { describe, expect, it } from 'vitest';
import { fusionarAjustes, fusionarLibretas, sonIguales } from '../src/almacen/fusion';
import { repartirEnLotes } from '../src/sincronizacion/lotes';

const palabra = (texto: string, fonemas = 'a'): DatosDeLibreta['pronunciaciones'][number] => ({
  palabra: texto,
  silabas: [{ fonemas, nucleo: 'a', tonica: true, letras: 1 }],
});
const libreta = (
  nombre: string,
  ...pronunciaciones: DatosDeLibreta['pronunciaciones']
): DatosDeLibreta => ({ nombre, pronunciaciones });

describe('fusionarLibretas', () => {
  const base = libreta('Base', palabra('a'), palabra('b'));

  it('junta lo que agregó cada lado', () => {
    const local = libreta('Base', palabra('a'), palabra('b'), palabra('c'));
    const remoto = libreta('Base', palabra('a'), palabra('b'), palabra('d'));
    expect(fusionarLibretas({ base, local, remoto })).toEqual(
      libreta('Base', palabra('a'), palabra('b'), palabra('d'), palabra('c')),
    );
  });

  it('lo que un lado quitó y el otro no tocó, se quita', () => {
    const local = libreta('Base', palabra('b'));
    const remoto = libreta('Base', palabra('a'));
    expect(fusionarLibretas({ base, local, remoto })).toEqual(libreta('Base'));
  });

  it('si los dos cambiaron la misma palabra, gana la de aquí', () => {
    const local = libreta('Base', palabra('a', 'la'), palabra('b'));
    const remoto = libreta('Base', palabra('a', 'ra'), palabra('b', 'ba'));
    expect(fusionarLibretas({ base, local, remoto })).toEqual(
      libreta('Base', palabra('a', 'la'), palabra('b', 'ba')),
    );
  });

  it('el nombre es el del lado que lo cambió', () => {
    expect(fusionarLibretas({ base, local: base, remoto: libreta('Remoto') }).nombre).toBe('Remoto');
    expect(fusionarLibretas({ base, local: libreta('Local'), remoto: base }).nombre).toBe('Local');
  });

  it('sin saber qué había antes, no quita ninguna palabra', () => {
    const local = libreta('Local', palabra('a', 'la'));
    const remoto = libreta('Remoto', palabra('b'));
    expect(fusionarLibretas({ base: undefined, local, remoto })).toEqual(
      libreta('Local', palabra('b'), palabra('a', 'la')),
    );
  });
});

describe('fusionarAjustes', () => {
  const base: DatosDeAjuste = { perfil: 'latino', tolerancia: 'estricta', alcanceVersos: 4 };

  it('toma de cada lado lo que cambió, y gana el de aquí si ambos cambiaron lo mismo', () => {
    const local: DatosDeAjuste = { ...base, tolerancia: 'flexible', alcanceVersos: 8 };
    const remoto: DatosDeAjuste = { ...base, perfil: 'caribeno', alcanceVersos: 'todo' };
    expect(fusionarAjustes({ base, local, remoto })).toEqual({
      perfil: 'caribeno',
      tolerancia: 'flexible',
      alcanceVersos: 8,
    });
  });

  it('sin saber qué había antes, valen los de la cuenta', () => {
    const remoto: DatosDeAjuste = { ...base, perfil: 'castellano' };
    expect(fusionarAjustes({ base: undefined, local: base, remoto })).toEqual(remoto);
  });
});

describe('sonIguales', () => {
  it('compara por contenido, sin importar el orden de las claves', () => {
    expect(sonIguales({ a: [1, { b: null }], c: 'x' }, { c: 'x', a: [1, { b: null }] })).toBe(true);
    expect(sonIguales({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sonIguales({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sonIguales(null, {})).toBe(false);
  });
});

describe('repartirEnLotes', () => {
  const cambio = (id: string, texto: string): Cambio<string> => ({
    idCambio: 'x',
    id,
    versionConocida: 0,
    eliminado: false,
    datos: texto,
  });
  const ids = (lotes: Cambio<string>[][]) => lotes.map((lote) => lote.map(({ id }) => id));
  const pesoDe = (cambios: Cambio<string>[]) =>
    new TextEncoder().encode(JSON.stringify({ cambios })).length;

  it('mantiene todo junto si cabe, justo hasta el máximo', () => {
    const cambios = [cambio('a', 'x'), cambio('b', 'y')];
    expect(ids(repartirEnLotes(cambios, pesoDe(cambios)))).toEqual([['a', 'b']]);
    expect(ids(repartirEnLotes(cambios, pesoDe(cambios) - 1))).toEqual([['a'], ['b']]);
  });

  it('mide bytes y no caracteres', () => {
    const cambios = [cambio('a', 'ñ'.repeat(100)), cambio('b', 'ñ'.repeat(100))];
    expect(ids(repartirEnLotes(cambios, JSON.stringify({ cambios }).length))).toEqual([['a'], ['b']]);
  });

  it('uno que no cabe va solo, y conserva el orden', () => {
    const cambios = [cambio('a', 'x'), cambio('b', 'x'.repeat(900)), cambio('c', 'x')];
    expect(ids(repartirEnLotes(cambios, 400))).toEqual([['a'], ['b'], ['c']]);
    expect(repartirEnLotes([], 400)).toEqual([]);
  });
});
