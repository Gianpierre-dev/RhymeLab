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
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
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
  const lineas = createInterface({ input: createReadStream(archivo, 'utf8'), crlfDelay: Infinity });
  const total = await cargarPalabras(bd, lineas);
  console.info(`Palabras cargadas: ${total}.`);
} finally {
  await cerrar();
}
