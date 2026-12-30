/**
 * Genera el archivo con el que se llena la tabla `palabra_rima`:
 *
 *     pnpm generar:rimas
 *
 * Queda en `paquetes/datos/.cache/palabra-rima.csv`, fuera del control de versiones.
 * No escribe en ninguna base: de eso se encarga `cargar:rimas`, en `paquetes/api`.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ARCHIVO_RIMAS, leerDatosIngles } from './archivos';
import { AFIJOS_DEL_ESPANOL, obtenerFuente, PALABRAS_DEL_ESPANOL } from './fuentes';
import { leerAfijos } from './lexico-espanol';
import { escribirCsv, filasDelEspanol, filasDelIngles } from './palabras-con-rima';

const [palabras, afijos] = await Promise.all([
  obtenerFuente(PALABRAS_DEL_ESPANOL),
  obtenerFuente(AFIJOS_DEL_ESPANOL),
]);
const espanol = filasDelEspanol(palabras, leerAfijos(afijos));
const ingles = filasDelIngles(leerDatosIngles());
const contenido = escribirCsv([...espanol, ...ingles]);
writeFileSync(ARCHIVO_RIMAS, contenido);

console.log(`Filas: ${espanol.length} en español y ${ingles.length} en inglés`);
console.log(`Tamaño: ${(Buffer.byteLength(contenido) / 1024 / 1024).toFixed(1)} MB`);
console.log(fileURLToPath(ARCHIVO_RIMAS));
