import {
  esquemaConsultaDeBusqueda,
  LIMITES,
  type RespuestaDeBusqueda,
} from '@rhymelab/contratos';
import { Hono } from 'hono';
import type { Dependencias } from '../aplicacion';
import { ControlDeIntentos, limitesDeBusqueda } from '../autenticacion/limite-de-intentos';
import type { EntornoDeApp } from '../http/entorno';
import { validar } from '../http/entrada';
import { crearFragmento } from './fragmento';
import { normalizar } from './normalizar';

/** Búsqueda en el título y el texto de las letras del usuario. */
export function crearRutasDeBusqueda({ bd, reloj }: Pick<Dependencias, 'bd' | 'reloj'>) {
  const intentos = new ControlDeIntentos(bd, reloj);

  return new Hono<EntornoDeApp>().get('/', async (c) => {
    const { texto, desde, limite } = validar(esquemaConsultaDeBusqueda, c.req.query());
    await intentos.exigir(limitesDeBusqueda(c.var.usuario.id));

    const letras = await c.var.acceso.buscarLetras({
      terminos: normalizar(texto),
      desde,
      limite: limite + 1,
    });
    const resultados = letras.slice(0, limite).map((letra) => ({
      id: letra.id,
      libretaId: letra.libretaId,
      titulo: letra.titulo,
      actualizadoEn: letra.actualizadoEn.toISOString(),
      fragmento: crearFragmento(letra.texto, texto),
    }));
    return c.json({
      resultados,
      hayMas: letras.length > limite && desde + limite <= LIMITES.resultadosSalteados,
    } satisfies RespuestaDeBusqueda);
  });
}
