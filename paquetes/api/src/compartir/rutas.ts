import {
  CABECERA_DE_ENLACE,
  esquemaNuevoEnlace,
  type LetraCompartida,
  type RespuestaDeEnlaceNuevo,
  type RespuestaDeEnlaces,
} from '@rhymelab/contratos';
import { Hono } from 'hono';
import type { Dependencias } from '../aplicacion';
import { origenDeLaPeticion } from '../autenticacion/direccion-ip';
import { ControlDeIntentos, limitesDeLetraCompartida } from '../autenticacion/limite-de-intentos';
import type { EntornoDeApp } from '../http/entorno';
import { exigirIdDeRuta, leerCuerpo, limitarCuerpo } from '../http/entrada';
import { ErrorDeApi } from '../http/errores';
import { crearEnlace, listarEnlaces, revocarEnlace } from './enlaces';
import { leerLetraCompartida } from './lectura-publica';

const TAMANO_MAXIMO = 1024;

/** Lo que hace el dueño de una letra con sus enlaces. Exige sesión. */
export function crearRutasDeEnlaces(reloj: () => Date) {
  return new Hono<EntornoDeApp>()
    .post('/letras/:id/enlaces', limitarCuerpo(TAMANO_MAXIMO), async (c) => {
      const id = exigirIdDeRuta(c.req.param('id'));
      const { venceEn } = await leerCuerpo(c, esquemaNuevoEnlace);
      const nuevo = await crearEnlace(c.var.acceso, id, venceEn, reloj());
      return c.json(nuevo satisfies RespuestaDeEnlaceNuevo, 201);
    })
    .get('/letras/:id/enlaces', async (c) => {
      const enlaces = await listarEnlaces(c.var.acceso, exigirIdDeRuta(c.req.param('id')));
      return c.json({ enlaces } satisfies RespuestaDeEnlaces);
    })
    .delete('/enlaces/:id', async (c) => {
      await revocarEnlace(c.var.acceso, exigirIdDeRuta(c.req.param('id')), reloj());
      return c.body(null, 204);
    });
}

/**
 * Lo que ve quien abre un enlace. Es la única lectura de datos sin sesión. Las
 * cabeceras `Cache-Control: no-store` y `Referrer-Policy: no-referrer` las pone la
 * aplicación en todas sus respuestas.
 */
export function crearRutaPublica({ bd, reloj, configuracion }: Dependencias) {
  const intentos = new ControlDeIntentos(bd, reloj);

  return new Hono<EntornoDeApp>().get('/', async (c) => {
    const origen = origenDeLaPeticion(c, configuracion.cabeceraIp);
    await intentos.exigir(limitesDeLetraCompartida(origen));
    const token = c.req.header(CABECERA_DE_ENLACE) ?? '';
    const letra = await leerLetraCompartida(bd, token, reloj());
    if (letra === undefined) throw new ErrorDeApi('no_encontrado');
    return c.json(letra satisfies LetraCompartida);
  });
}
