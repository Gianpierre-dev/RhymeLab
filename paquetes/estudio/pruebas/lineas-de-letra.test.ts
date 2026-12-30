import { describe, expect, it } from 'vitest';
import { lineasDeLetra } from '../src/logica/lineas-de-letra';
import { construirMarcas } from '../src/logica/marcas';
import { filasDelMargen } from '../src/logica/margen';
import { VISTA_INICIAL } from '../src/logica/vista';
import { analisisDe } from './ayudas';

const TEXTO = 'tengo la mente frágil\n\nsiempre voy más ágil 🎤';

describe('líneas de la letra para leer', () => {
  const analisis = analisisDe(TEXTO);
  const lineas = lineasDeLetra(TEXTO, analisis, VISTA_INICIAL);

  it('los fragmentos de cada línea reconstruyen su texto exacto', () => {
    const textos = lineas.map(({ fragmentos }) => fragmentos.map(({ texto }) => texto).join(''));
    expect(textos).toEqual(TEXTO.split('\n'));
  });

  it('pinta los mismos fragmentos y con las mismas marcas que el editor', () => {
    const marcas = construirMarcas(analisis, VISTA_INICIAL);
    const pintados = lineas.flatMap(({ fragmentos }) =>
      fragmentos.filter(({ marca }) => marca).map(({ texto, marca }) => ({ texto, marca })),
    );
    expect(marcas.length).toBeGreaterThan(0);
    expect(pintados).toEqual(
      marcas.map((marca) => ({ texto: TEXTO.slice(marca.inicio, marca.fin), marca })),
    );
  });

  it('lleva el número de barra y el conteo del margen; la línea vacía no tiene', () => {
    const filas = lineas.map(({ fila }) => fila);
    expect(filas).toEqual(filasDelMargen(analisis.versos));
    expect(filas.map((fila) => fila?.barra ?? null)).toEqual([1, null, 2]);
  });
});
