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

const configuracion = leerConfiguracion(process.env);
const { bd } = conectar({
  url: configuracion.urlBaseDeDatos,
  conexiones: configuracion.conexionesBd,
});
const reloj = () => new Date();
const almacenamiento =
  configuracion.almacenamiento && crearAlmacenamientoS3(configuracion.almacenamiento, { reloj });
const app = crearAplicacion({ bd, reloj, configuracion, almacenamiento });

/** Bun levanta el servidor con lo que exporta el archivo de entrada. */
export default {
  port: configuracion.puerto,
  hostname: configuracion.anfitrion,
  maxRequestBodySize: CUERPO_MAXIMO,
  fetch: (peticion: Request, servidor: ServidorDeBun) =>
    app.fetch(peticion, { ipConexion: servidor.requestIP(peticion)?.address }),
};
