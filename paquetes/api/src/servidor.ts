import { crearAlmacenamientoS3 } from './almacenamiento/s3';
import { crearAplicacion } from './aplicacion';
import { conectar } from './bd/conexion';
import { leerConfiguracion } from './configuracion';

/** Lo único propio de Bun que usa la API: la IP de cada conexión. */
interface ServidorDeBun {
  requestIP(peticion: Request): { readonly address: string } | null;
}

/** Por encima del mayor límite de las rutas; corta antes de leer cuerpos enormes. */
const CUERPO_MAXIMO = 4 * 1024 * 1024;
/**
 * Segundos sin tráfico antes de cortar una conexión. Por encima de lo que espera la
 * aplicación (20 s): con el valor por defecto de Bun, 10 s, una respuesta lenta se
 * cortaba sin error en vez de llegar.
 */
const ESPERA_SIN_TRAFICO = 30;

const configuracion = leerConfiguracion(process.env);
const { bd } = conectar({
  url: configuracion.urlBaseDeDatos,
  conexiones: configuracion.conexionesBd,
});
const reloj = () => new Date();
const almacenamiento =
  configuracion.almacenamiento && crearAlmacenamientoS3(configuracion.almacenamiento, { reloj });
const app = crearAplicacion({
  bd,
  reloj,
  configuracion,
  almacenamiento,
  origenDelAlmacenamiento: configuracion.almacenamiento?.puntoDeAcceso,
});

/** Bun levanta el servidor con lo que exporta el archivo de entrada. */
export default {
  port: configuracion.puerto,
  hostname: configuracion.anfitrion,
  maxRequestBodySize: CUERPO_MAXIMO,
  idleTimeout: ESPERA_SIN_TRAFICO,
  fetch: (peticion: Request, servidor: ServidorDeBun) =>
    app.fetch(peticion, { ipConexion: servidor.requestIP(peticion)?.address }),
};
