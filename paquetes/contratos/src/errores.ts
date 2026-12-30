import * as v from 'valibot';

export const CODIGOS_DE_ERROR = [
  'credenciales_invalidas',
  'cuerpo_demasiado_grande',
  'cuota_excedida',
  'datos_invalidos',
  'demasiados_intentos',
  'email_registrado',
  'error_interno',
  'json_invalido',
  'no_encontrado',
  'origen_no_permitido',
  'sin_sesion',
  'tipo_de_contenido_invalido',
] as const;

/** Forma de toda respuesta de error de la API. El cliente decide por `codigo`. */
export const esquemaError = v.object({
  error: v.object({
    codigo: v.picklist(CODIGOS_DE_ERROR),
    mensaje: v.string(),
    /** Solo en `datos_invalidos`: qué campo falla y por qué. */
    detalles: v.optional(v.array(v.object({ campo: v.string(), mensaje: v.string() }))),
  }),
});

export type CodigoDeError = (typeof CODIGOS_DE_ERROR)[number];
export type RespuestaDeError = v.InferOutput<typeof esquemaError>;
export type DetalleDeError = NonNullable<RespuestaDeError['error']['detalles']>[number];
