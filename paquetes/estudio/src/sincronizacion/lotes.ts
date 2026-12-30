import type { Cambio } from '@rhymelab/contratos';

/** El servidor admite 2 MB (2 097 152 bytes) por petición; queda un margen. */
export const BYTES_POR_ENVIO = 2_000_000;

const CODIFICADOR = new TextEncoder();
const pesoDe = (valor: unknown) => CODIFICADOR.encode(JSON.stringify(valor)).length;
const PESO_DEL_SOBRE = pesoDe({ cambios: [] });

/** Reparte los cambios, sin alterar su orden, para que ningún envío pase del máximo. */
export function repartirEnLotes<T>(
  cambios: readonly Cambio<T>[],
  maximo = BYTES_POR_ENVIO,
): Cambio<T>[][] {
  const lotes: Cambio<T>[][] = [];
  let peso = Infinity;
  for (const cambio of cambios) {
    const suyo = pesoDe(cambio) + 1;
    const lote = lotes.at(-1);
    // La coma del último no se escribe.
    if (lote === undefined || peso + suyo - 1 > maximo) {
      lotes.push([cambio]);
      peso = PESO_DEL_SOBRE + suyo;
    } else {
      lote.push(cambio);
      peso += suyo;
    }
  }
  return lotes;
}
