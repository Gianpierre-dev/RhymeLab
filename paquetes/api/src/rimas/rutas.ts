import { esquemaConsultaDeRimas, type RespuestaDeRimas } from '@rhymelab/contratos';
import { Hono } from 'hono';
import type { Dependencias } from '../aplicacion';
import { ControlDeIntentos, limitesDeRimas } from '../autenticacion/limite-de-intentos';
import type { EntornoDeApp } from '../http/entorno';
import { validar } from '../http/entrada';
import { buscarSugerencias } from './consulta';

/**
 * Sugerencias de rima. El cliente envía la clave que calculó el motor: el servidor
 * no analiza palabras ni carga diccionarios.
 */
export function crearRutasDeRimas({ bd, reloj }: Pick<Dependencias, 'bd' | 'reloj'>) {
  const intentos = new ControlDeIntentos(bd, reloj);

  return new Hono<EntornoDeApp>().get('/', async (c) => {
    const consulta = validar(esquemaConsultaDeRimas, c.req.query());
    await intentos.exigir(limitesDeRimas(c.var.usuario.id));
    const sugerencias = await buscarSugerencias(bd, consulta);
    return c.json({ sugerencias } satisfies RespuestaDeRimas);
  });
}
