import { readFileSync } from 'node:fs';
import {
  analizarLetra,
  crearDiccionarioCompacto,
  type AnalisisLetra,
  type DiccionarioPronunciacion,
  type OpcionesAnalisis,
  type Rango,
  type VersoAnalizado,
} from '@rhymelab/motor';

const CARPETA_DEL_DICCIONARIO = new URL('../../datos/generado/', import.meta.url);

/** Bytes de un archivo del diccionario, en un búfer propio. */
export function leerBytes(nombre: string): ArrayBuffer {
  return Uint8Array.from(readFileSync(new URL(nombre, CARPETA_DEL_DICCIONARIO))).buffer;
}

export function cargarDiccionarioIngles(): DiccionarioPronunciacion {
  return crearDiccionarioCompacto({
    texto: readFileSync(new URL('ingles.txt', CARPETA_DEL_DICCIONARIO), 'latin1'),
    indice: new Uint32Array(leerBytes('ingles.idx')),
  });
}

/** Rango de la enésima aparición de un fragmento. */
export function rangoDe(texto: string, fragmento: string, aparicion = 1): Rango {
  let inicio = -1;
  for (let vez = 0; vez < aparicion; vez += 1) inicio = texto.indexOf(fragmento, inicio + 1);
  if (inicio < 0) throw new Error(`«${fragmento}» no está en el texto de prueba`);
  return { inicio, fin: inicio + fragmento.length };
}

export function cortar(texto: string, { inicio, fin }: Rango): string {
  return texto.slice(inicio, fin);
}

export function versosDe(texto: string, opciones: OpcionesAnalisis = {}): VersoAnalizado[] {
  return analizarLetra(texto, opciones).versos;
}

export function analisisDe(texto: string, opciones: OpcionesAnalisis = {}): AnalisisLetra {
  return analizarLetra(texto, opciones);
}
