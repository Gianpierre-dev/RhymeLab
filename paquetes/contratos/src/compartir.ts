import * as v from 'valibot';
import { PERFILES_FONETICOS } from './ajuste';
import { esquemaFecha, esquemaFechaRecibida, esquemaIdentificador } from './comun';
import { esquemaDatosDeLetra } from './letra';

/**
 * Cabecera de `GET /api/letra-compartida` con el token del enlace. No va en la URL
 * para que no quede en los registros del servidor ni del proxy.
 */
export const CABECERA_DE_ENLACE = 'x-enlace-compartido';

/** Cuerpo de `POST /api/letras/:id/enlaces`. */
export const esquemaNuevoEnlace = v.strictObject({
  /** Sin fecha, el enlace dura hasta que se revoque. */
  venceEn: v.optional(v.nullable(esquemaFechaRecibida), null),
});

const esquemaEnlace = v.object({
  id: esquemaIdentificador,
  creadoEn: esquemaFecha,
  venceEn: v.nullable(esquemaFecha),
  revocadoEn: v.nullable(esquemaFecha),
});

export const esquemaRespuestaDeEnlaceNuevo = v.object({
  enlace: esquemaEnlace,
  /** Solo se conoce ahora: el servidor guarda su resumen. */
  token: v.string(),
});

/** Respuesta de `GET /api/letras/:id/enlaces`. */
export const esquemaRespuestaDeEnlaces = v.object({
  /** Del más reciente al más antiguo, incluidos los revocados y los vencidos. */
  enlaces: v.array(esquemaEnlace),
});

const { rimasManuales, acentosForzados } = esquemaDatosDeLetra.entries;

/** Todo lo que ve quien abre un enlace: ningún dato de su dueño. */
export const esquemaLetraCompartida = v.strictObject({
  titulo: v.string(),
  texto: v.string(),
  rimasManuales,
  acentosForzados,
  /** Perfil fonético con que se pinta. */
  perfil: v.picklist(PERFILES_FONETICOS),
});

export type EnlaceCompartido = v.InferOutput<typeof esquemaEnlace>;
export type RespuestaDeEnlaceNuevo = v.InferOutput<typeof esquemaRespuestaDeEnlaceNuevo>;
export type RespuestaDeEnlaces = v.InferOutput<typeof esquemaRespuestaDeEnlaces>;
export type LetraCompartida = v.InferOutput<typeof esquemaLetraCompartida>;
