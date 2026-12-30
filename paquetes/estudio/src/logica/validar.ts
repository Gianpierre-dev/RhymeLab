/* Sin nada del almacén: también lo usa la página pública, que debe pesar poco. */

export type Validacion<T> =
  | { readonly valido: true; readonly datos: T }
  | { readonly valido: false; readonly motivo: string };

export type Validador<T> = (valor: unknown) => Validacion<T>;

/** La parte del estándar Standard Schema que implementan los esquemas de `contratos`. */
export interface EsquemaDeContrato<T> {
  readonly '~standard': {
    readonly validate: (valor: unknown) => ResultadoDeEsquema<T> | Promise<ResultadoDeEsquema<T>>;
  };
}
type ResultadoDeEsquema<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly { readonly message: string }[] };

/** Valida con un esquema de `contratos`, sin depender de su librería. */
export function validarCon<T>(esquema: EsquemaDeContrato<T>): Validador<T> {
  return (valor) => {
    const resultado = esquema['~standard'].validate(valor);
    if (resultado instanceof Promise) throw new TypeError('El esquema debe ser síncrono.');
    if (resultado.issues === undefined) return { valido: true, datos: resultado.value };
    return { valido: false, motivo: resultado.issues[0]?.message ?? 'Los datos no son válidos.' };
  };
}
