import { describe, expect, it } from 'vitest';
import { analizarLetra, type OpcionesAnalisis } from '../src/index';
import { cargarDiccionarioIngles, leerLetra } from './archivos';

const CALENTAMIENTO = 20;
const CORRIDAS = 50;

const diccionarioIngles = cargarDiccionarioIngles();

function medianaDe(tiempos: readonly number[]): number {
  const ordenados = [...tiempos].sort((uno, otro) => uno - otro);
  return ordenados[Math.floor(ordenados.length / 2)] ?? Infinity;
}

/** Mediana en milisegundos de `analizarLetra`, que no conserva caché entre corridas. */
function medir(letra: string, opciones: OpcionesAnalisis): number {
  const analizar = () => analizarLetra(letra, { ...opciones, diccionarioIngles });
  for (let i = 0; i < CALENTAMIENTO; i += 1) analizar();

  const tiempos = Array.from({ length: CORRIDAS }, () => {
    const inicio = performance.now();
    analizar();
    return performance.now() - inicio;
  });
  return medianaDe(tiempos);
}

describe('rendimiento', () => {
  it.each<[nombre: string, archivo: string, versos: number, opciones: OpcionesAnalisis, limite: number]>([
    ['1, estricta', 'estrofa-16.txt', 16, { tolerancia: 'estricta', alcanceVersos: 4 }, 10],
    ['1, flexible', 'estrofa-16.txt', 16, { tolerancia: 'flexible', alcanceVersos: 4 }, 10],
    ['2', 'letra-96.txt', 96, { tolerancia: 'flexible', alcanceVersos: 'todo' }, 50],
    ['3', 'estribillo-96.txt', 96, { tolerancia: 'flexible', alcanceVersos: 'todo' }, 50],
  ])('benchmark %s (%s, %i versos)', (nombre, archivo, cantidad, opciones, limite) => {
    const letra = leerLetra(archivo);
    const { versos } = analizarLetra(letra, { ...opciones, diccionarioIngles });
    expect(versos.filter(({ silabas }) => silabas.length > 0)).toHaveLength(cantidad);
    expect(versos.some(({ tramos }) => tramos.length > 0)).toBe(true);

    const mediana = medir(letra, opciones);
    console.info(`Benchmark ${nombre}: mediana de ${mediana.toFixed(2)} ms en ${CORRIDAS} corridas`);
    expect(mediana).toBeLessThan(limite);
  });
});
