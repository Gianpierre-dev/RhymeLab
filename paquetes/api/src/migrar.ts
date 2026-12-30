import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { conectar } from './bd/conexion';
import { leerConfiguracion } from './configuracion';

const MIGRACIONES = fileURLToPath(new URL('../migraciones', import.meta.url));

const { urlBaseDeDatos } = leerConfiguracion(process.env);
const { bd, cerrar } = conectar({ url: urlBaseDeDatos, conexiones: 1 });
try {
  await migrate(bd, { migrationsFolder: MIGRACIONES });
  console.info('Migraciones aplicadas.');
} finally {
  await cerrar();
}
