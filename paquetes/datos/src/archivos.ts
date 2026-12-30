import { readFileSync, writeFileSync } from 'node:fs';
import type { DatosDiccionarioCompacto } from '@rhymelab/motor';

const CARPETA_GENERADO = new URL('../generado/', import.meta.url);

export const ARCHIVO_TEXTO = new URL('ingles.txt', CARPETA_GENERADO);
/** Enteros sin signo de 32 bits, en orden little-endian. */
export const ARCHIVO_INDICE = new URL('ingles.idx', CARPETA_GENERADO);
export const ARCHIVO_LICENCIA = new URL('LICENCIA-CMUDICT.txt', CARPETA_GENERADO);
/** Filas de la tabla `palabra_rima`. No se versiona: se genera cuando hace falta. */
export const ARCHIVO_RIMAS = new URL('../.cache/palabra-rima.csv', import.meta.url);

export function guardarDatosIngles(datos: DatosDiccionarioCompacto): void {
  const { buffer, byteOffset, byteLength } = datos.indice;
  writeFileSync(ARCHIVO_TEXTO, datos.texto);
  writeFileSync(ARCHIVO_INDICE, new Uint8Array(buffer, byteOffset, byteLength));
}

/** Lee del disco los datos generados, listos para `crearDiccionarioCompacto`. */
export function leerDatosIngles(): DatosDiccionarioCompacto {
  const bytes = readFileSync(ARCHIVO_INDICE);
  // Copia alineada a 4 bytes: el búfer de Node puede empezar en cualquier posición.
  return {
    texto: readFileSync(ARCHIVO_TEXTO, 'latin1'),
    indice: new Uint32Array(Uint8Array.from(bytes).buffer),
  };
}
