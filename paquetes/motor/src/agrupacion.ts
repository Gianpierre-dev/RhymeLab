/** Un trozo de verso, por las posiciones que ocupa dentro de él. */
export interface Trozo {
  readonly verso: number;
  readonly primera: number;
  readonly ultima: number;
}

export interface TrozoAgrupado<T extends Trozo> {
  readonly trozo: T;
  /** Compartido por los trozos unidos entre sí; desde 1, por orden de aparición. */
  readonly id: number;
}

function seSolapan(a: Trozo, b: Trozo): boolean {
  return a.verso === b.verso && a.primera <= b.ultima && b.primera <= a.ultima;
}

function claveDe({ verso, primera, ultima }: Trozo): string {
  return `${verso}:${primera}:${ultima}`;
}

/**
 * Elige parejas de trozos en el orden recibido, de la mejor a la peor: una pareja entra
 * si ninguno de sus trozos pisa a otro ya elegido, salvo que sea ese mismo trozo. Los que
 * quedan unidos, también a través de un tercero, comparten id. Devuelve los de cada
 * verso, en orden y sin solaparse.
 */
export function agruparParejas<T extends Trozo>(
  cantidadDeVersos: number,
  parejas: Iterable<readonly [T, T]>,
): TrozoAgrupado<T>[][] {
  const elegidos = Array.from({ length: cantidadDeVersos }, (): T[] => []);
  // Cada trozo elegido apunta a otro de su grupo; el que se apunta a sí mismo lo representa.
  const padres = new Map<string, string>();

  const representante = (clave: string): string => {
    const padre = padres.get(clave) ?? clave;
    return padre === clave ? clave : representante(padre);
  };
  const cabe = (trozo: T): boolean =>
    padres.has(claveDe(trozo)) ||
    !(elegidos[trozo.verso] ?? []).some((otro) => seSolapan(otro, trozo));
  const elegir = (trozo: T): void => {
    const clave = claveDe(trozo);
    if (padres.has(clave)) return;
    padres.set(clave, clave);
    elegidos[trozo.verso]?.push(trozo);
  };

  for (const [a, b] of parejas) {
    if (seSolapan(a, b) || !cabe(a) || !cabe(b)) continue;
    elegir(a);
    elegir(b);
    padres.set(representante(claveDe(b)), representante(claveDe(a)));
  }

  const ids = new Map<string, number>();
  return elegidos.map((trozos) =>
    trozos
      .sort((uno, otro) => uno.primera - otro.primera)
      .map((trozo) => {
        const raiz = representante(claveDe(trozo));
        const id = ids.get(raiz) ?? ids.size + 1;
        ids.set(raiz, id);
        return { trozo, id };
      }),
  );
}
