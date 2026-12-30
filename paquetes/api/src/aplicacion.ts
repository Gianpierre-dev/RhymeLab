import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { crearAutenticacion } from './autenticacion/better-auth';
import { crearRutasDeAcceso } from './autenticacion/rutas';
import { exigirSesion } from './autenticacion/sesion';
import type { Almacenamiento } from './almacenamiento/almacenamiento';
import type { BaseDeDatos } from './bd/conexion';
import { crearRutasDeBiblioteca } from './biblioteca/rutas';
import { crearRutasDeBusqueda } from './busqueda/rutas';
import { crearRutaPublica, crearRutasDeEnlaces } from './compartir/rutas';
import type { ConfiguracionDeApp } from './configuracion';
import { crearRutasDeEstadisticas } from './estadisticas/rutas';
import { crearRutasDeHistorial } from './historial/rutas';
import { crearRutasDeArchivos } from './http/archivos';
import type { EntornoDeApp } from './http/entorno';
import { ErrorDeApi } from './http/errores';
import { exigirOrigen } from './http/origen';
import { politicaDeContenido } from './http/politica-de-contenido';
import { registrarFallo } from './http/registro-de-fallos';
import { crearRutaDeSalud } from './http/salud';
import { crearRutasDeRimas } from './rimas/rutas';
import { crearRutasDeSincronizacion } from './sincronizacion/rutas';

export interface Dependencias {
  readonly bd: BaseDeDatos;
  readonly reloj: () => Date;
  readonly configuracion: ConfiguracionDeApp;
  /** Sin él, las rutas de la biblioteca responden 503 y el resto funciona igual. */
  readonly almacenamiento?: Almacenamiento | undefined;
  /** Origen al que el navegador sube y del que baja los archivos de la biblioteca. */
  readonly origenDelAlmacenamiento?: string | undefined;
}

function crearApi(dependencias: Dependencias) {
  const { bd, configuracion } = dependencias;
  const { origenApp } = configuracion;
  const autenticacion = crearAutenticacion(bd, configuracion);

  const api = new Hono<EntornoDeApp>();
  api.use(async (c, next) => {
    await next();
    c.header('cache-control', 'no-store');
  });
  api.use(cors({ origin: [origenApp], credentials: true }));
  api.use(exigirOrigen(origenApp));
  api.use(exigirSesion(bd, autenticacion));
  api.route('/', crearRutasDeAcceso(dependencias, autenticacion));
  api.route('/sincronizacion', crearRutasDeSincronizacion(dependencias));
  api.route('/biblioteca', crearRutasDeBiblioteca(dependencias));
  api.route('/rimas', crearRutasDeRimas(dependencias));
  api.route('/letras', crearRutasDeHistorial(dependencias.reloj));
  api.route('/', crearRutasDeEnlaces(dependencias.reloj));
  api.route('/letra-compartida', crearRutaPublica(dependencias));
  api.route('/busqueda', crearRutasDeBusqueda(dependencias));
  api.route('/estadisticas', crearRutasDeEstadisticas(dependencias.reloj));
  // Cierra el prefijo: una ruta que no existe no debe acabar en los archivos de la app.
  api.all('/*', (c) => c.notFound());
  return api;
}

export function crearAplicacion(dependencias: Dependencias) {
  const { directorioApp } = dependencias.configuracion;
  const app = new Hono<EntornoDeApp>();

  app.use(
    secureHeaders({
      contentSecurityPolicy: politicaDeContenido(dependencias.origenDelAlmacenamiento),
    }),
  );
  app.onError((error, c) => {
    if (error instanceof ErrorDeApi) return error.responder();
    registrarFallo(error, `${c.req.method} ${c.req.path}`);
    return new ErrorDeApi('error_interno').responder();
  });
  app.notFound(() => new ErrorDeApi('no_encontrado').responder());

  app.route('/api', crearApi(dependencias));
  app.route('/salud', crearRutaDeSalud(dependencias.bd));
  if (directorioApp !== '') app.route('/', crearRutasDeArchivos(directorioApp));
  return app;
}
