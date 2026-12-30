import * as v from 'valibot';
import { esquemaDatosDeAjuste, ID_DE_AJUSTES } from './ajuste';
import { esquemaEntero, esquemaFecha, esquemaIdentificador, LIMITES } from './comun';
import { esquemaDatosDeLetra } from './letra';
import { esquemaDatosDeLibreta } from './libreta';

/**
 * Recursos sincronizables. Una letra apunta a su libreta, así que un cliente
 * envía primero `libretas` y después `letras`.
 */
export const RECURSOS = ['libretas', 'letras', 'ajustes'] as const;
export type Recurso = (typeof RECURSOS)[number];

type EsquemaDeId = v.GenericSchema<string, string>;

function crearEsquemas<TDatos extends v.GenericSchema>(datos: TDatos, id: EsquemaDeId) {
  const identidad = {
    /** Generado por el cliente para cada cambio. Reenviarlo devuelve el mismo resultado. */
    idCambio: esquemaIdentificador,
    id,
    /** Última versión del servidor que el cliente conocía; 0 si el registro es nuevo. */
    versionConocida: esquemaEntero,
  };
  const cambio = v.variant('eliminado', [
    v.strictObject({ ...identidad, eliminado: v.literal(false), datos }),
    v.strictObject({ ...identidad, eliminado: v.literal(true) }),
  ]);

  const marcas = { id, version: esquemaEntero, actualizadoEn: esquemaFecha };
  const registro = v.variant('eliminado', [
    v.object({ ...marcas, eliminado: v.literal(false), datos }),
    v.object({ ...marcas, eliminado: v.literal(true) }),
  ]);

  const origen = { idCambio: esquemaIdentificador, id };
  const resultado = v.variant('estado', [
    /** Guardado. `version` es la que el cliente debe enviar en su próximo cambio. */
    v.object({ ...origen, estado: v.literal('aplicado'), version: esquemaEntero }),
    /** Solo letras: el cambio se guardó en `copia`; `actual` es lo que ya había. */
    v.object({ ...origen, estado: v.literal('copia_en_conflicto'), copia: registro, actual: registro }),
    /** No se guardó: el cliente combina con `actual` y envía un cambio nuevo. */
    v.object({ ...origen, estado: v.literal('conflicto'), actual: registro }),
    /** El usuario no tiene ese registro. */
    v.object({ ...origen, estado: v.literal('inexistente') }),
    v.object({
      ...origen,
      estado: v.literal('rechazado'),
      motivo: v.picklist(['libreta_inexistente', 'cambio_reutilizado']),
    }),
  ]);

  return {
    cambio,
    registro,
    envio: v.strictObject({
      cambios: v.pipe(
        v.array(cambio),
        v.minLength(1, 'No hay cambios para guardar.'),
        v.maxLength(
          LIMITES.cambiosPorEnvio,
          `Envía hasta ${LIMITES.cambiosPorEnvio} cambios por vez.`,
        ),
      ),
    }),
    respuestaDeEnvio: v.object({ resultados: v.array(resultado) }),
    respuestaDeTraida: v.object({
      registros: v.array(registro),
      /** Valor de `desde` para la próxima petición. */
      cursor: esquemaEntero,
      hayMas: v.boolean(),
    }),
  };
}

export const ESQUEMAS_DE_RECURSO = {
  libretas: crearEsquemas(esquemaDatosDeLibreta, esquemaIdentificador),
  letras: crearEsquemas(esquemaDatosDeLetra, esquemaIdentificador),
  ajustes: crearEsquemas(
    esquemaDatosDeAjuste,
    v.literal(ID_DE_AJUSTES, 'Los ajustes usan un identificador fijo.'),
  ),
};

const enteroDeConsulta = v.pipe(
  v.string(),
  v.regex(/^\d{1,15}$/, 'Debe ser un número entero.'),
  v.transform(Number),
);

/** Parámetros de `GET /api/sincronizacion/:recurso`. */
export const esquemaConsultaDeTraida = v.object({
  desde: v.optional(enteroDeConsulta, '0'),
  limite: v.optional(
    v.pipe(
      enteroDeConsulta,
      v.minValue(1, 'El límite mínimo es 1.'),
      v.maxValue(
        LIMITES.registrosPorPagina,
        `El límite máximo es ${LIMITES.registrosPorPagina}.`,
      ),
    ),
    String(LIMITES.registrosPorPagina),
  ),
});

interface IdentidadDeCambio {
  readonly idCambio: string;
  readonly id: string;
  readonly versionConocida: number;
}

export type Cambio<TDatos> = IdentidadDeCambio &
  ({ readonly eliminado: false; readonly datos: TDatos } | { readonly eliminado: true });

interface MarcasDeRegistro {
  readonly id: string;
  readonly version: number;
  readonly actualizadoEn: string;
}

export type RegistroSincronizado<TDatos> = MarcasDeRegistro &
  ({ readonly eliminado: false; readonly datos: TDatos } | { readonly eliminado: true });

export type MotivoDeRechazo = 'libreta_inexistente' | 'cambio_reutilizado';

export type ResultadoDeCambio<TDatos> = { readonly idCambio: string; readonly id: string } & (
  | { readonly estado: 'aplicado'; readonly version: number }
  | {
      readonly estado: 'copia_en_conflicto';
      readonly copia: RegistroSincronizado<TDatos>;
      readonly actual: RegistroSincronizado<TDatos>;
    }
  | { readonly estado: 'conflicto'; readonly actual: RegistroSincronizado<TDatos> }
  | { readonly estado: 'inexistente' }
  | { readonly estado: 'rechazado'; readonly motivo: MotivoDeRechazo }
);

export interface RespuestaDeEnvio<TDatos> {
  readonly resultados: readonly ResultadoDeCambio<TDatos>[];
}

export interface RespuestaDeTraida<TDatos> {
  readonly registros: readonly RegistroSincronizado<TDatos>[];
  readonly cursor: number;
  readonly hayMas: boolean;
}
