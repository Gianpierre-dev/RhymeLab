/**
 * Llena la tabla `palabra_rima` con el archivo que escribe `pnpm generar:rimas`.
 * Reemplaza su contenido completo y no toca ninguna otra tabla. Antes hay que
 * aplicar las migraciones.
 *
 *     DATABASE_URL=postgres://... pnpm --filter @rhymelab/api cargar:rimas
 *
 * `dev:cargar-rimas` hace lo mismo con la base del `.env` de desarrollo. Acepta la
 * ruta de otro archivo como argumento.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { conectar } from './bd/conexion';
import { cargarPalabras } from './rimas/carga';

const ARCHIVO_POR_DEFECTO = fileURLToPath(
  new URL('../../datos/.cache/palabra-rima.csv', import.meta.url),
);

const url = process.env.DATABASE_URL;
if (url === undefined || url === '') {
  throw new Error('Falta DATABASE_URL, la conexión a la base de datos');
}
const archivo = process.argv[2] ?? ARCHIVO_POR_DEFECTO;

const { bd, cerrar } = conectar({ url, conexiones: 1 });
try {
  // El archivo entero, que son unos 25 MB. Un lector de líneas sobre un flujo empieza a
  // emitir al crearse: mientras la transacción se abre contra una base remota las líneas
  // se pierden y la carga queda esperando para siempre.
  const lineas = (await readFile(archivo, 'utf8')).split(/\r?\n/);
  const total = await cargarPalabras(bd, lineas);
  console.info(`Palabras cargadas: ${total}.`);
} finally {
  await cerrar();
}
