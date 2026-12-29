import { readFileSync } from 'node:fs';
import { crearDiccionarioCompacto, type DiccionarioPronunciacion } from '../src/index';

const CARPETA_DE_LETRAS = new URL('./letras/', import.meta.url);
const CARPETA_DEL_DICCIONARIO = new URL('../../datos/generado/', import.meta.url);

/** Lee una letra de prueba, con los saltos de línea unificados. */
export function leerLetra(nombre: string): string {
  return readFileSync(new URL(nombre, CARPETA_DE_LETRAS), 'utf8')
    .replaceAll('\r\n', '\n')
    .trimEnd();
}

/** Diccionario de inglés completo, el mismo que usa la aplicación. */
export function cargarDiccionarioIngles(): DiccionarioPronunciacion {
  // Copia alineada a 4 bytes: el búfer de Node puede empezar en cualquier posición.
  const bytes = Uint8Array.from(readFileSync(new URL('ingles.idx', CARPETA_DEL_DICCIONARIO)));
  return crearDiccionarioCompacto({
    texto: readFileSync(new URL('ingles.txt', CARPETA_DEL_DICCIONARIO), 'latin1'),
    indice: new Uint32Array(bytes.buffer),
  });
}
