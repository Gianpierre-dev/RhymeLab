/**
 * API de desarrollo sobre una base en memoria: no necesita PostgreSQL y al cerrarla se pierde
 * todo. Escucha solo en este equipo.
 *
 *   pnpm exec bun paquetes/api/herramientas/servidor-local.ts [palabra-rima.csv]
 *
 * `PORT` (3000) es su puerto y `ORIGEN_APP` (http://localhost:5173), desde dónde se abre la app.
 * `DIRECTORIO_APP` es la carpeta de un build de la app, para probarla en el mismo origen que la API.
 * Las `ALMACEN_*` son las de `almacen-local.ts`; sin ellas, no hay biblioteca en la nube.
 * Con el archivo de `generar:rimas` carga todas las palabras; sin él, unas pocas de ejemplo.
 */
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { crearAlmacenamientoS3 } from '../src/almacenamiento/s3';
import { crearAplicacion } from '../src/aplicacion';
import * as esquema from '../src/bd/esquema';
import { cargarPalabras } from '../src/rimas/carga';
import { leerAlmacenLocal } from './almacen-local';

const ANFITRION = '127.0.0.1';
const TAMANO_MAXIMO = 2 * 1024 * 1024;
const LINEAS_DE_EJEMPLO = [
  'palabra,idioma,silabas,clave_consonante,clave_asonante,frecuencia',
  'ágil,espanol,2,A-i:ajil,A-i,3',
  'frágil,espanol,2,A-i:ajil,A-i,2',
  'fácil,espanol,2,A-i:asil,A-i,4',
];

const bd = drizzle({ client: await PGlite.create(), schema: esquema });
await migrate(bd, { migrationsFolder: fileURLToPath(new URL('../migraciones', import.meta.url)) });
const archivo = process.argv[2];
const lineas = archivo === undefined ? LINEAS_DE_EJEMPLO : createInterface(createReadStream(archivo));
console.info(`Palabras para rimar: ${await cargarPalabras(bd, lineas)}`);

const reloj = () => new Date();
const almacen = leerAlmacenLocal(process.env);
console.info(`Archivos en la nube: ${almacen?.puntoDeAcceso ?? 'sin configurar'}`);

const app = crearAplicacion({
  bd,
  reloj,
  almacenamiento: almacen && crearAlmacenamientoS3(almacen, { reloj }),
  configuracion: {
    secretoSesion: 'solo-para-desarrollo-en-este-equipo',
    origenApp: process.env.ORIGEN_APP ?? 'http://localhost:5173',
    cabeceraIp: '',
    directorioApp: process.env.DIRECTORIO_APP ?? '',
  },
});

// Bun levanta el servidor que describe la exportación por defecto.
export default {
  hostname: ANFITRION,
  port: Number(process.env.PORT ?? 3000),
  maxRequestBodySize: TAMANO_MAXIMO,
  fetch: (peticion: Request) => app.fetch(peticion, { ipConexion: ANFITRION }),
};
