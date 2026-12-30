import { FallaLocal } from '../almacen/motivo';
import { ErrorDeApi, FallaDeConexion } from './cliente';

export interface ErroresDeFormulario {
  readonly general: string;
  readonly campos: Readonly<Record<string, string>>;
}

const conUnidad = (cantidad: number, unidad: string) =>
  `${cantidad} ${unidad}${cantidad === 1 ? '' : 's'}`;

/** Redondea hacia arriba: nadie debe volver antes de tiempo. */
export function duracion(segundos: number): string {
  if (segundos < 60) return conUnidad(Math.ceil(segundos), 'segundo');
  if (segundos < 3600) return conUnidad(Math.ceil(segundos / 60), 'minuto');
  return conUnidad(Math.ceil(segundos / 3600), 'hora');
}

export function mensajeDeError(error: unknown): string {
  if (error instanceof FallaDeConexion) {
    return 'No hay conexión con el servidor. Revisa tu red y vuelve a intentarlo.';
  }
  if (error instanceof FallaLocal) return error.message;
  if (!(error instanceof ErrorDeApi)) return 'Algo salió mal. Vuelve a intentarlo.';
  if (error.codigo === 'demasiados_intentos' && error.esperaSegundos !== null) {
    return `Demasiados intentos. Vuelve a probar en ${duracion(error.esperaSegundos)}.`;
  }
  return error.message;
}

export function erroresDeFormulario(error: unknown): ErroresDeFormulario {
  if (error instanceof ErrorDeApi) {
    if (error.codigo === 'email_registrado') return { general: '', campos: { email: error.message } };
    if (error.detalles.length > 0) {
      // Queda el primero de cada campo.
      const campos = Object.fromEntries(
        error.detalles.toReversed().map(({ campo, mensaje }) => [campo, mensaje]),
      );
      return { general: '', campos };
    }
  }
  return { general: mensajeDeError(error), campos: {} };
}
