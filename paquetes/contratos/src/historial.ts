import * as v from 'valibot';
import { esquemaEntero, esquemaFecha, esquemaIdentificador } from './comun';

const marcasDeVersion = { version: esquemaEntero, titulo: v.string(), creadoEn: esquemaFecha };

/** Respuesta de `GET /api/letras/:id/versiones`. */
export const esquemaRespuestaDeVersiones = v.object({
  /** De la más reciente a la más antigua, sin su texto. */
  versiones: v.array(v.object({ ...marcasDeVersion, caracteres: v.number() })),
});

/** Respuesta de `GET /api/letras/:id/versiones/:version`. */
export const esquemaVersionDeLetra = v.object({ ...marcasDeVersion, texto: v.string() });

/**
 * Cuerpo de `POST /api/letras/:id/versiones/:version/restauracion`. Es un cambio
 * como los de la sincronización: responde un `ResultadoDeCambio`.
 */
export const esquemaRestauracion = v.strictObject({
  idCambio: esquemaIdentificador,
  versionConocida: esquemaEntero,
});

export type RespuestaDeVersiones = v.InferOutput<typeof esquemaRespuestaDeVersiones>;
export type ResumenDeVersion = RespuestaDeVersiones['versiones'][number];
export type VersionDeLetra = v.InferOutput<typeof esquemaVersionDeLetra>;
export type Restauracion = v.InferOutput<typeof esquemaRestauracion>;
