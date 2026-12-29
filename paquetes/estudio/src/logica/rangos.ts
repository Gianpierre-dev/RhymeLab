import type { ChangeDesc } from '@codemirror/state';
import type { Rango } from '@rhymelab/motor';

export function seSolapan(uno: Rango, otro: Rango): boolean {
  return uno.inicio < otro.fin && otro.inicio < uno.fin;
}

/** Ordena los rangos con contenido y une los que se pisan. */
export function unirRangos(rangos: readonly Rango[]): Rango[] {
  const ordenados = rangos
    .filter(({ inicio, fin }) => fin > inicio)
    .toSorted((uno, otro) => uno.inicio - otro.inicio);

  return ordenados.reduce<Rango[]>((unidos, { inicio, fin }) => {
    const ultimo = unidos.at(-1);
    if (ultimo === undefined || inicio >= ultimo.fin) return [...unidos, { inicio, fin }];
    return [...unidos.slice(0, -1), { inicio: ultimo.inicio, fin: Math.max(ultimo.fin, fin) }];
  }, []);
}

/** Cuántos caracteres del rango borra o reemplaza una edición. */
function contarBorrados({ inicio, fin }: Rango, cambios: ChangeDesc): number {
  let borrados = 0;
  cambios.iterChangedRanges((desde, hasta) => {
    borrados += Math.max(0, Math.min(hasta, fin) - Math.max(desde, inicio));
  });
  return borrados;
}

/**
 * Mueve un rango junto con su texto tras una edición. Lo que se escribe justo en
 * sus bordes queda fuera. Devuelve `null` si no queda nada de su contenido.
 */
export function trasladarRango<R extends Rango>(rango: R, cambios: ChangeDesc): R | null {
  if (contarBorrados(rango, cambios) >= rango.fin - rango.inicio) return null;
  return {
    ...rango,
    inicio: cambios.mapPos(rango.inicio, 1),
    fin: cambios.mapPos(rango.fin, -1),
  };
}

/** Traslada varios rangos y descarta los que se quedan sin contenido. */
export function trasladarRangos<R extends Rango>(rangos: readonly R[], cambios: ChangeDesc): R[] {
  return rangos
    .map((rango) => trasladarRango(rango, cambios))
    .filter((rango) => rango !== null);
}
