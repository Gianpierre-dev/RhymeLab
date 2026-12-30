import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export interface Fuente {
  /** Nombre del archivo en la caché. */
  readonly archivo: string;
  /** Dirección fija a un commit. */
  readonly url: string;
  readonly sha256: string;
}

const CMUDICT =
  'https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690';
const DICCIONARIOS_LIBREOFFICE =
  'https://raw.githubusercontent.com/LibreOffice/dictionaries/762abe74008b94b2ff06db6f4024b59a8254c467/es';

/** CMU Pronouncing Dictionary. Licencia BSD de dos cláusulas. */
export const PRONUNCIACIONES: Fuente = {
  archivo: 'cmudict.dict',
  url: `${CMUDICT}/cmudict.dict`,
  sha256: '81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22',
};

/** Se copia junto al archivo generado: la licencia exige conservar el aviso. */
export const LICENCIA_CMUDICT: Fuente = {
  archivo: 'cmudict-LICENSE',
  url: `${CMUDICT}/LICENSE`,
  sha256: 'bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a',
};

/**
 * Diccionario ortográfico RLA-ES (Perú), con licencia GPL 3, LGPL 3 o MPL 1.1 a
 * elección. Clasifica las palabras inglesas y da las formas del español de la tabla
 * `palabra_rima`. Ese archivo de carga no se versiona ni se distribuye.
 */
export const PALABRAS_DEL_ESPANOL: Fuente = {
  archivo: 'es_PE.dic',
  url: `${DICCIONARIOS_LIBREOFFICE}/es_PE.dic`,
  sha256: '1d810a0a319fee329000538cf4df76621bb71228172558b87490f8b9c19b9d75',
};

export const AFIJOS_DEL_ESPANOL: Fuente = {
  archivo: 'es_PE.aff',
  url: `${DICCIONARIOS_LIBREOFFICE}/es_PE.aff`,
  sha256: 'd966cb748e4a688ed75ec84b50c0835ac438e5325ee4fce703a093794f9cba7e',
};

const CARPETA_CACHE = new URL('../.cache/', import.meta.url);

function sumaDe(contenido: Uint8Array): string {
  return createHash('sha256').update(contenido).digest('hex');
}

async function leerDeCache(fuente: Fuente): Promise<Uint8Array | null> {
  try {
    const contenido = await readFile(new URL(fuente.archivo, CARPETA_CACHE));
    return sumaDe(contenido) === fuente.sha256 ? contenido : null;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

/** Contenido de una fuente, desde la caché o la red, con su suma verificada. */
export async function obtenerFuente(fuente: Fuente): Promise<string> {
  const guardado = await leerDeCache(fuente);
  if (guardado !== null) return new TextDecoder().decode(guardado);

  const respuesta = await fetch(fuente.url);
  if (!respuesta.ok) {
    throw new Error(`No se pudo descargar ${fuente.url}: ${respuesta.status}`);
  }
  const contenido = new Uint8Array(await respuesta.arrayBuffer());
  const suma = sumaDe(contenido);
  if (suma !== fuente.sha256) {
    throw new Error(`La suma de ${fuente.url} no coincide: ${suma}`);
  }

  await mkdir(fileURLToPath(CARPETA_CACHE), { recursive: true });
  await writeFile(new URL(fuente.archivo, CARPETA_CACHE), contenido);
  return new TextDecoder().decode(contenido);
}
