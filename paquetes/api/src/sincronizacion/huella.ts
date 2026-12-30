import { createHash } from 'node:crypto';
import type { Cambio } from '@rhymelab/contratos';

/** Ordena los campos de cada objeto: el orden en que llegan no cambia el contenido. */
function conCamposOrdenados(_clave: string, valor: unknown): unknown {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) return valor;
  return Object.fromEntries(Object.entries(valor).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Resumen estable de un cambio ya validado: dos cambios iguales tienen la misma huella. */
export function huellaDe(cambio: Cambio<unknown>): string {
  return createHash('sha256').update(JSON.stringify(cambio, conCamposOrdenados)).digest('base64url');
}
