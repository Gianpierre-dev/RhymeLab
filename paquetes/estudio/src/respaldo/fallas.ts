import { ErrorDeApi } from '../red/cliente';
import type { Falla } from './cola-de-archivos';

/** Este archivo no se puede mover, y volver a intentarlo no lo cambia. */
export class ArchivoImposible extends Error {
  override readonly name = 'ArchivoImposible';
}

/** Milisegundos para que terminen o venzan otras subidas de la cuenta. */
const ESPERA_DE_TURNO = 60_000;

function clasificarErrorDeApi({ estado, codigo, message, esperaSegundos }: ErrorDeApi): Falla {
  switch (codigo) {
    case 'espacio_insuficiente':
      return { accion: 'parar', causa: 'sinEspacio' };
    case 'almacenamiento_no_configurado':
      return { accion: 'parar', causa: 'sinServicio' };
    case 'demasiadas_subidas':
      return { accion: 'reintentar', esperaMs: ESPERA_DE_TURNO };
    // Quien sube ya olvidó esa subida: el próximo intento pide otra.
    case 'subida_incompleta':
    case 'no_encontrado':
      return { accion: 'reintentar' };
  }
  if (estado === 401) return { accion: 'parar', causa: 'sinSesion' };
  if (estado === 400 || estado === 413) return { accion: 'descartar', motivo: message };
  if (esperaSegundos !== null) return { accion: 'reintentar', esperaMs: esperaSegundos * 1000 };
  return { accion: 'reintentar' };
}

export function clasificarFalla(error: unknown): Falla {
  if (error instanceof ArchivoImposible) return { accion: 'descartar', motivo: error.message };
  if (error instanceof ErrorDeApi) return clasificarErrorDeApi(error);
  return { accion: 'reintentar' };
}
