import {
  ESQUEMAS_DE_RECURSO,
  esquemaConsultaDeTraida,
  RECURSOS,
  type Cambio,
  type Recurso,
  type RegistroSincronizado,
  type RespuestaDeEnvio,
  type RespuestaDeTraida,
} from '@rhymelab/contratos';
import { Hono } from 'hono';
import * as v from 'valibot';
import type { AccesoDeUsuario } from '../bd/acceso-de-usuario';
import type { EntornoDeApp } from '../http/entorno';
import { exigirIdDeRuta, leerCuerpo, limitarCuerpo, validar } from '../http/entrada';
import { ErrorDeApi } from '../http/errores';
import { almacenDeAjustes } from './ajustes';
import type { Almacen, TablaSincronizada } from './almacen';
import { almacenDeEstimulos } from './estimulos';
import { almacenDeLetras } from './letras';
import { almacenDeLibretas } from './libretas';
import { almacenDeSesiones } from './sesiones';
import { Sincronizador } from './sincronizador';

/**
 * Cabe un registro con todo al máximo de `LIMITES`, aun con cada carácter escapado
 * en JSON (unos 1,3 MB). Un envío con varios registros grandes se reparte en más.
 */
const TAMANO_MAXIMO = 2 * 1024 * 1024;

/** Un recurso visto desde las rutas, sin el tipo de sus datos. */
interface Servicio {
  enviar(acceso: AccesoDeUsuario, cuerpo: unknown): Promise<RespuestaDeEnvio<unknown>>;
  traer(acceso: AccesoDeUsuario, desde: number, limite: number): Promise<RespuestaDeTraida<unknown>>;
  leer(acceso: AccesoDeUsuario, id: string): Promise<RegistroSincronizado<unknown> | undefined>;
}

function crearServicio<T extends TablaSincronizada, TDatos>(
  recurso: Recurso,
  esquemaDeEnvio: v.GenericSchema<unknown, { cambios: Cambio<TDatos>[] }>,
  almacen: Almacen<T, TDatos>,
  reloj: () => Date,
): Servicio {
  const sincronizador = new Sincronizador(recurso, almacen, reloj);
  return {
    enviar: async (acceso, cuerpo) => {
      const { cambios } = validar(esquemaDeEnvio, cuerpo);
      return { resultados: await sincronizador.enviar(acceso, cambios) };
    },
    traer: (acceso, desde, limite) => sincronizador.traer(acceso, desde, limite),
    leer: (acceso, id) => sincronizador.leer(acceso, id),
  };
}

export function crearRutasDeSincronizacion(reloj: () => Date) {
  const { libretas, letras, ajustes, sesiones, estimulos } = ESQUEMAS_DE_RECURSO;
  const servicios: Record<Recurso, Servicio> = {
    libretas: crearServicio('libretas', libretas.envio, almacenDeLibretas, reloj),
    letras: crearServicio('letras', letras.envio, almacenDeLetras, reloj),
    ajustes: crearServicio('ajustes', ajustes.envio, almacenDeAjustes, reloj),
    sesiones: crearServicio('sesiones', sesiones.envio, almacenDeSesiones, reloj),
    estimulos: crearServicio('estimulos', estimulos.envio, almacenDeEstimulos, reloj),
  };

  function servicioDe(nombre: string): Servicio {
    const recurso = RECURSOS.find((candidato) => candidato === nombre);
    if (recurso === undefined) throw new ErrorDeApi('no_encontrado');
    return servicios[recurso];
  }

  return new Hono<EntornoDeApp>()
    .get('/:recurso', async (c) => {
      const servicio = servicioDe(c.req.param('recurso'));
      const { desde, limite } = validar(esquemaConsultaDeTraida, c.req.query());
      return c.json(await servicio.traer(c.var.acceso, desde, limite));
    })
    .post('/:recurso', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const servicio = servicioDe(c.req.param('recurso'));
      return c.json(await servicio.enviar(c.var.acceso, await leerCuerpo(c, v.unknown())));
    })
    .get('/:recurso/:id', async (c) => {
      const servicio = servicioDe(c.req.param('recurso'));
      const registro = await servicio.leer(c.var.acceso, exigirIdDeRuta(c.req.param('id')));
      if (registro === undefined) throw new ErrorDeApi('no_encontrado');
      return c.json(registro);
    });
}
