import { esquemaRestauracion, type RespuestaDeVersiones } from '@rhymelab/contratos';
import { Hono } from 'hono';
import type { EntornoDeApp } from '../http/entorno';
import { exigirEnteroDeRuta, exigirIdDeRuta, leerCuerpo, limitarCuerpo } from '../http/entrada';
import { almacenDeLetras } from '../sincronizacion/letras';
import { Sincronizador } from '../sincronizacion/sincronizador';
import { leerVersion, listarVersiones, restaurarVersion } from './historial';

const TAMANO_MAXIMO = 1024;

/** Versiones guardadas de una letra. */
export function crearRutasDeHistorial(reloj: () => Date) {
  const letras = new Sincronizador('letras', almacenDeLetras, reloj);

  return new Hono<EntornoDeApp>()
    .get('/:id/versiones', async (c) => {
      const id = exigirIdDeRuta(c.req.param('id'));
      const versiones = await listarVersiones(c.var.acceso, id);
      return c.json({ versiones } satisfies RespuestaDeVersiones);
    })
    .get('/:id/versiones/:version', async (c) => {
      const id = exigirIdDeRuta(c.req.param('id'));
      const version = exigirEnteroDeRuta(c.req.param('version'));
      return c.json(await leerVersion(c.var.acceso, id, version));
    })
    .post('/:id/versiones/:version/restauracion', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const id = exigirIdDeRuta(c.req.param('id'));
      const version = exigirEnteroDeRuta(c.req.param('version'));
      const pedido = await leerCuerpo(c, esquemaRestauracion);
      return c.json(await restaurarVersion(c.var.acceso, letras, id, version, pedido));
    });
}
