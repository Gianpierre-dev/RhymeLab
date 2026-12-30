import {
  esquemaNuevaSubida,
  type RespuestaDeConfirmacion,
  type RespuestaDeDescarga,
  type RespuestaDeSubida,
} from '@rhymelab/contratos';
import { Hono, type Context } from 'hono';
import type { Dependencias } from '../aplicacion';
import {
  ControlDeIntentos,
  limitesDeConfirmaciones,
  limitesDeDescargas,
  limitesDeSubidas,
} from '../autenticacion/limite-de-intentos';
import type { EntornoDeApp } from '../http/entorno';
import { exigirIdDeRuta, leerCuerpo, limitarCuerpo } from '../http/entrada';
import { ErrorDeApi } from '../http/errores';
import {
  confirmarSubida,
  pedirDescarga,
  pedirSubida,
  type ContextoDeBiblioteca,
} from './archivos';

const TAMANO_MAXIMO = 4 * 1024;

/**
 * Emite las URL con que el navegador sube y baja archivos directo del almacenamiento.
 * El borrado no tiene ruta: ocurre al eliminar la pista o la toma que usa el archivo.
 */
export function crearRutasDeBiblioteca({ bd, reloj, almacenamiento }: Dependencias) {
  const intentos = new ControlDeIntentos(bd, reloj);

  function contextoDe(c: Context<EntornoDeApp>): ContextoDeBiblioteca {
    if (almacenamiento === undefined) throw new ErrorDeApi('almacenamiento_no_configurado');
    return { acceso: c.var.acceso, almacenamiento, reloj };
  }

  return new Hono<EntornoDeApp>()
    .post('/subidas', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const contexto = contextoDe(c);
      const subida = await leerCuerpo(c, esquemaNuevaSubida);
      const { id } = c.var.usuario;
      await intentos.exigir(limitesDeSubidas(id));
      const respuesta = await pedirSubida(contexto, id, subida);
      return c.json(respuesta satisfies RespuestaDeSubida, 201);
    })
    .post('/subidas/:id/confirmacion', async (c) => {
      const contexto = contextoDe(c);
      const id = exigirIdDeRuta(c.req.param('id'));
      await intentos.exigir(limitesDeConfirmaciones(c.var.usuario.id));
      const respuesta = await confirmarSubida(contexto, id);
      return c.json(respuesta satisfies RespuestaDeConfirmacion);
    })
    .get('/archivos/:id/descarga', async (c) => {
      const contexto = contextoDe(c);
      const id = exigirIdDeRuta(c.req.param('id'));
      await intentos.exigir(limitesDeDescargas(c.var.usuario.id));
      return c.json((await pedirDescarga(contexto, id)) satisfies RespuestaDeDescarga);
    });
}
