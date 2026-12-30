import type { ErroresDeFormulario } from '../red/mensajes';

/** La parte del estándar Standard Schema que dice en qué campo está cada problema. */
interface EsquemaDeFormulario<T> {
  readonly '~standard': {
    readonly validate: (valor: unknown) => Resultado<T> | Promise<Resultado<T>>;
  };
}
type Resultado<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly Problema[] };
interface Problema {
  readonly message: string;
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
}

function campoDe({ path = [] }: Problema): string {
  const [primero] = path;
  return String(typeof primero === 'object' ? primero.key : (primero ?? ''));
}

/** Los mismos esquemas que usa el servidor, para avisar antes de enviar. */
export function validarFormulario<T>(
  esquema: EsquemaDeFormulario<T>,
  valores: unknown,
): { readonly datos: T } | ErroresDeFormulario {
  const resultado = esquema['~standard'].validate(valores);
  if (resultado instanceof Promise) throw new TypeError('El esquema debe ser síncrono.');
  if (resultado.issues === undefined) return { datos: resultado.value };
  // Queda el primer problema de cada campo.
  const campos = Object.fromEntries(
    resultado.issues.toReversed().map((problema) => [campoDe(problema), problema.message]),
  );
  return { general: '', campos };
}
