import * as v from 'valibot';
import { esquemaDatosDeAjuste, ID_DE_AJUSTES } from './ajuste';
import { esquemaDatosDePista, esquemaDatosDeToma } from './biblioteca';
import {
  enteroDeConsulta,
  esquemaEntero,
  esquemaFecha,
  esquemaIdentificador,
  LIMITES,
} from './comun';
import { esquemaDatosDeEstimulo, esquemaDatosDeSesion } from './entrenamiento';
import { esquemaDatosDeLetra } from './letra';
import { esquemaDatosDeLibreta } from './libreta';

/**
 * Recursos sincronizables. Una letra apunta a su libreta, así que un cliente
 * envía primero `libretas` y después `letras`. Una toma apunta a su letra y va
 * después; de una pista y de una toma se confirma antes su archivo.
 */
export const RECURSOS = [
  'libretas',
  'letras',
  'ajustes',
  'sesiones',
  'estimulos',
  'pistas',
  'tomas',
] as const;
export type Recurso = (typeof RECURSOS)[number];

export const MOTIVOS_DE_RECHAZO = [
  /** La libreta de la letra no existe o está eliminada. */
  'libreta_inexistente',
  /** Ese `idCambio` ya se usó con otro contenido. */
  'cambio_reutilizado',
  /** El usuario llegó a uno de los máximos de `CUOTAS`. */
  'cuota_excedida',
  /** La letra de la toma no existe o está eliminada. */
  'letra_inexistente',
  /** El archivo no se confirmó, venció, es de otra clase o ya lo usa otro registro. */
  'archivo_inexistente',
] as const;
export type MotivoDeRechazo = (typeof MOTIVOS_DE_RECHAZO)[number];

type EsquemaDeId = v.GenericSchema<string, string>;

/** `id` es opcional solo para el tipo genérico: los esquemas de abajo siempre lo exigen. */
function sinRegistrosRepetidos(cambios: readonly { readonly id?: string }[]): boolean {
  return new Set(cambios.map(({ id }) => id)).size === cambios.length;
}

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

  const informado = v.union([
    registro,
    v.object({ ...marcas, eliminado: v.literal(false), datosOmitidos: v.literal(true) }),
  ]);

  const origen = { idCambio: esquemaIdentificador, id };
  const resultado = v.variant('estado', [
    /** Guardado. `version` es la que el cliente debe enviar en su próximo cambio. */
    v.object({ ...origen, estado: v.literal('aplicado'), version: esquemaEntero }),
    /** Solo letras: el cambio se guardó en `copia`; `actual` es lo que ya había. */
    v.object({
      ...origen,
      estado: v.literal('copia_en_conflicto'),
      copia: informado,
      actual: informado,
    }),
    /** No se guardó: el cliente combina con `actual` y envía un cambio nuevo. */
    v.object({ ...origen, estado: v.literal('conflicto'), actual: informado }),
    /** El usuario no tiene ese registro. */
    v.object({ ...origen, estado: v.literal('inexistente') }),
    v.object({
      ...origen,
      estado: v.literal('rechazado'),
      motivo: v.picklist(MOTIVOS_DE_RECHAZO),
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
        v.check(
          (cambios) => sinRegistrosRepetidos(cambios),
          'Envía un solo cambio por registro en cada envío.',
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
  sesiones: crearEsquemas(esquemaDatosDeSesion, esquemaIdentificador),
  estimulos: crearEsquemas(esquemaDatosDeEstimulo, esquemaIdentificador),
  pistas: crearEsquemas(esquemaDatosDePista, esquemaIdentificador),
  tomas: crearEsquemas(esquemaDatosDeToma, esquemaIdentificador),
};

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

/**
 * Un registro en la respuesta a un envío. Si la respuesta ya pesa demasiado llega
 * sin sus datos, y el cliente los pide por su identificador o en la próxima traída.
 */
export type RegistroInformado<TDatos> =
  | RegistroSincronizado<TDatos>
  | (MarcasDeRegistro & { readonly eliminado: false; readonly datosOmitidos: true });

export type ResultadoDeCambio<TDatos> = { readonly idCambio: string; readonly id: string } & (
  | { readonly estado: 'aplicado'; readonly version: number }
  | {
      readonly estado: 'copia_en_conflicto';
      readonly copia: RegistroInformado<TDatos>;
      readonly actual: RegistroInformado<TDatos>;
    }
  | { readonly estado: 'conflicto'; readonly actual: RegistroInformado<TDatos> }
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
