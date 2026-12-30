/**
 * Deja junto a cada archivo de texto de la app compilada su versión Brotli (`.br`), que
 * es la que entrega la API cuando el navegador la acepta. Se ejecuta una vez, al compilar.
 *
 *     bun herramientas/comprimir-app.ts <carpeta de la app compilada>
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

/** Lo demás (imágenes, fuentes woff2, audio) ya viene comprimido. */
const COMPRIMIBLES: ReadonlySet<string> = new Set([
  '.html',
  '.js',
  '.css',
  '.svg',
  '.json',
  '.txt',
  '.idx',
  '.wasm',
  '.webmanifest',
]);
/** Por debajo de esto, la cabecera de la respuesta pesa más que lo que se ahorra. */
const BYTES_MINIMOS = 1_024;

const carpeta = process.argv[2];
if (carpeta === undefined) throw new Error('Falta la carpeta de la app compilada');

let archivos = 0;
let antes = 0;
let despues = 0;

for (const entrada of await readdir(carpeta, { recursive: true, withFileTypes: true })) {
  if (!entrada.isFile() || !COMPRIMIBLES.has(extname(entrada.name))) continue;
  const ruta = join(entrada.parentPath, entrada.name);
  const contenido = await readFile(ruta);
  if (contenido.byteLength < BYTES_MINIMOS) continue;

  const comprimido = brotliCompressSync(contenido, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
      [constants.BROTLI_PARAM_SIZE_HINT]: contenido.byteLength,
    },
  });
  await writeFile(`${ruta}.br`, comprimido);
  archivos += 1;
  antes += contenido.byteLength;
  despues += comprimido.byteLength;
}

if (archivos === 0) throw new Error(`No hay nada que comprimir en ${carpeta}`);
const enKb = (bytes: number) => `${(bytes / 1_024).toFixed(1)} KB`;
console.info(`Comprimidos ${archivos} archivos: ${enKb(antes)} quedan en ${enKb(despues)}.`);
