import * as v from 'valibot';
import {
  enteroDeConsulta,
  esquemaFecha,
  esquemaIdentificador,
  LIMITES,
  textoGuardable,
} from './comun';

const RESULTADOS_POR_DEFECTO = '20';

/** Parámetros de `GET /api/busqueda`. Un parámetro desconocido es un error 400. */
export const esquemaConsultaDeBusqueda = v.strictObject({
  /** Palabras completas, sin operadores: se buscan todas, sin distinguir tildes ni mayúsculas. */
  texto: v.pipe(
    textoGuardable(LIMITES.textoDeBusqueda),
    v.check((texto) => texto.trim() !== '', 'Escribe qué buscar.'),
    v.normalize('NFC'),
  ),
  /** Cuántos resultados saltar. */
  desde: v.optional(
    v.pipe(
      enteroDeConsulta,
      v.maxValue(
        LIMITES.resultadosSalteados,
        `Se puede avanzar hasta ${LIMITES.resultadosSalteados} resultados.`,
      ),
    ),
    '0',
  ),
  limite: v.optional(
    v.pipe(
      enteroDeConsulta,
      v.minValue(1, 'El límite mínimo es 1.'),
      v.maxValue(
        LIMITES.resultadosPorPagina,
        `El límite máximo es ${LIMITES.resultadosPorPagina}.`,
      ),
    ),
    RESULTADOS_POR_DEFECTO,
  ),
});

export type ConsultaDeBusqueda = v.InferOutput<typeof esquemaConsultaDeBusqueda>;

export const esquemaRespuestaDeBusqueda = v.object({
  /** De la más a la menos relevante. */
  resultados: v.array(
    v.object({
      id: esquemaIdentificador,
      libretaId: esquemaIdentificador,
      titulo: v.string(),
      actualizadoEn: esquemaFecha,
      /** Parte del texto, en trozos seguidos. Es texto plano: no lleva marcas ni HTML. */
      fragmento: v.array(v.object({ texto: v.string(), resaltado: v.boolean() })),
    }),
  ),
  /** Si hay otra página, que se pide sumando a `desde` los resultados recibidos. */
  hayMas: v.boolean(),
});

export type RespuestaDeBusqueda = v.InferOutput<typeof esquemaRespuestaDeBusqueda>;
export type ResultadoDeBusqueda = RespuestaDeBusqueda['resultados'][number];
export type TrozoDeTexto = ResultadoDeBusqueda['fragmento'][number];
