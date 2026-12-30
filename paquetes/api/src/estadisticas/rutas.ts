import { esquemaConsultaDeEstadisticas, type RespuestaDeEstadisticas } from '@rhymelab/contratos';
import { isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { sesionEntrenamiento } from '../bd/esquema';
import type { EntornoDeApp } from '../http/entorno';
import { validar } from '../http/entrada';
import { calcularRachas } from './racha';

/** Resumen de las sesiones de entrenamiento del usuario. */
export function crearRutasDeEstadisticas(reloj: () => Date) {
  return new Hono<EntornoDeApp>().get('/', async (c) => {
    const { zona } = validar(esquemaConsultaDeEstadisticas, c.req.query());
    const sesiones = await c.var.acceso.buscar(sesionEntrenamiento, {
      donde: isNull(sesionEntrenamiento.eliminadoEn),
    });
    const segundos = sesiones.reduce((suma, sesion) => suma + sesion.duracionSegundos, 0);
    const inicios = sesiones.map(({ iniciadaEn }) => iniciadaEn);
    return c.json({
      sesiones: sesiones.length,
      minutos: Math.floor(segundos / 60),
      ...calcularRachas(inicios, reloj(), zona),
    } satisfies RespuestaDeEstadisticas);
  });
}
