import * as v from 'valibot';
import { enteroDeConsulta, LIMITES, textoGuardable } from './comun';

export const IDIOMAS_DE_RIMA = ['espanol', 'ingles'] as const;
export type IdiomaDeRima = (typeof IDIOMAS_DE_RIMA)[number];

export const TIPOS_DE_RIMA = ['consonante', 'asonante'] as const;
export type TipoDeRima = (typeof TIPOS_DE_RIMA)[number];

const SUGERENCIAS_POR_DEFECTO = '40';

/** Parámetros de `GET /api/rimas`. Un parámetro desconocido es un error 400. */
export const esquemaConsultaDeRimas = v.strictObject({
  /** `claveConsonante` o `claveAsonante` del motor, según `tipo`. */
  clave: v.pipe(textoGuardable(LIMITES.claveDeRima), v.nonEmpty('Falta la clave de rima.')),
  /** La asonante incluye también las consonantes: comparten las vocales. */
  tipo: v.picklist(TIPOS_DE_RIMA, 'El tipo debe ser «consonante» o «asonante».'),
  idioma: v.optional(v.picklist(IDIOMAS_DE_RIMA, 'El idioma debe ser «espanol» o «ingles».')),
  silabas: v.optional(
    v.pipe(
      enteroDeConsulta,
      v.minValue(1, 'El mínimo es 1 sílaba.'),
      v.maxValue(LIMITES.silabasSugeridas, `El máximo es ${LIMITES.silabasSugeridas} sílabas.`),
    ),
  ),
  /** La palabra consultada (`palabra` en las claves del motor), para no sugerirla. */
  excluir: v.optional(
    v.pipe(
      textoGuardable(LIMITES.claveDeRima),
      v.transform((palabra) => palabra.normalize('NFC').toLowerCase()),
    ),
  ),
  limite: v.optional(
    v.pipe(
      enteroDeConsulta,
      v.minValue(1, 'El límite mínimo es 1.'),
      v.maxValue(
        LIMITES.sugerenciasPorConsulta,
        `El límite máximo es ${LIMITES.sugerenciasPorConsulta}.`,
      ),
    ),
    SUGERENCIAS_POR_DEFECTO,
  ),
});

/** Lo que envía el cliente, como texto de la URL. */
export type ParametrosDeRimas = v.InferInput<typeof esquemaConsultaDeRimas>;
export type ConsultaDeRimas = v.InferOutput<typeof esquemaConsultaDeRimas>;

export const esquemaRespuestaDeRimas = v.object({
  /** De la más a la menos usual. */
  sugerencias: v.array(
    v.object({
      palabra: v.string(),
      idioma: v.picklist(IDIOMAS_DE_RIMA),
      silabas: v.number(),
      /** Igual a la de la palabra consultada si la rima es consonante. */
      claveConsonante: v.string(),
    }),
  ),
});

export type RespuestaDeRimas = v.InferOutput<typeof esquemaRespuestaDeRimas>;
export type SugerenciaDeRima = RespuestaDeRimas['sugerencias'][number];
