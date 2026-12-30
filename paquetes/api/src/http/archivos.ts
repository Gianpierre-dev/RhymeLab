import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { etag } from 'hono/etag';
import { serveStatic } from 'hono/serve-static';
import type { EntornoDeApp } from './entorno';

/** Vite deja aquí los archivos que llevan un hash en el nombre. */
const CON_HASH = '/assets/';
const INMUTABLE = 'public, max-age=31536000, immutable';
const TIENE_EXTENSION = /\.[^/]+$/;
/** Hono entrega la ruta ya decodificada, salvo que otra parte no se pueda decodificar. */
const CARACTER_NULO = /\0|%00/;
/** Lo que admiten los sistemas de archivos de Linux por nombre, y un tope holgado para la ruta. */
const BYTES_POR_NOMBRE = 255;
const BYTES_POR_RUTA = 1_024;
const NO_ES_ARCHIVO: ReadonlySet<string> = new Set([
  'ENOENT',
  'EISDIR',
  'ENOTDIR',
  'EINVAL',
  'ENAMETOOLONG',
]);

/** Ningún archivo ni ruta de la app es así, y el sistema de archivos falla con ellas. */
function esImposible(ruta: string): boolean {
  return (
    CARACTER_NULO.test(ruta) ||
    Buffer.byteLength(ruta) > BYTES_POR_RUTA ||
    ruta.split('/').some((nombre) => Buffer.byteLength(nombre) > BYTES_POR_NOMBRE)
  );
}

async function leerArchivo(ruta: string) {
  try {
    return await readFile(ruta);
  } catch (error) {
    const codigo = error instanceof Error && 'code' in error ? String(error.code) : '';
    if (NO_ES_ARCHIVO.has(codigo)) return null;
    throw error;
  }
}

/** Sirve la app compilada: los `.br` que ya existan y `index.html` para sus rutas. */
export function crearRutasDeArchivos(directorio: string) {
  const comun = { root: directorio, join, getContent: leerArchivo, precompressed: true };
  const conHash = serveStatic({
    ...comun,
    onFound: (_ruta, c) => c.header('cache-control', INMUTABLE),
  });
  const sinHash = serveStatic({
    ...comun,
    onFound: (_ruta, c) => c.header('cache-control', 'no-cache'),
  });
  const pagina = serveStatic({
    ...comun,
    path: 'index.html',
    onFound: (_ruta, c) => c.header('cache-control', 'no-cache'),
  });

  const rutas = new Hono<EntornoDeApp>();
  rutas.use(async (c, next) => (esImposible(c.req.path) ? c.notFound() : next()));
  rutas.get(`${CON_HASH}*`, conHash, (c) => c.notFound());
  rutas.use(etag());
  rutas.get(
    '/*',
    sinHash,
    async (c, next) => (TIENE_EXTENSION.test(c.req.path) ? c.notFound() : next()),
    pagina,
  );
  return rutas;
}
