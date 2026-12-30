import type { EcoConsonantico, PalabraAnalizada } from './tipos';

/** Consonantes que dos fragmentos deben compartir para que se oiga el eco. */
const MINIMO_COMPARTIDAS = 4;
/** Parte de las consonantes del fragmento más largo que debe estar en el otro. */
const PROPORCION_MINIMA = 0.8;
/** Un fragmento es una palabra o dos seguidas: «atravesar» / «tras haber». */
const MAXIMO_DE_PALABRAS = 2;

const CONSONANTE = /ch|[^aeiou]/g;

export interface PalabrasDeVerso {
  readonly palabras: readonly PalabraAnalizada[];
  /** Posición del verso en el texto completo. */
  readonly desplazamiento: number;
}

interface Fragmento {
  readonly verso: number;
  readonly primera: number;
  readonly ultima: number;
  readonly inicio: number;
  readonly fin: number;
  readonly consonantes: readonly string[];
  readonly cuenta: ReadonlyMap<string, number>;
  /** Sonido de cada palabra, para reconocer las repetidas. */
  readonly sonidos: readonly string[];
}

interface Pareja {
  readonly a: Fragmento;
  readonly b: Fragmento;
  readonly compartidas: number;
  readonly proporcion: number;
}

/** La `r` suave y la fuerte cuentan como la misma consonante. */
function consonantesDe(sonido: string): string[] {
  return sonido.replaceAll('rr', 'r').match(CONSONANTE) ?? [];
}

function contar(consonantes: readonly string[]): Map<string, number> {
  const cuenta = new Map<string, number>();
  for (const consonante of consonantes) cuenta.set(consonante, (cuenta.get(consonante) ?? 0) + 1);
  return cuenta;
}

function fragmentosDe({ palabras, desplazamiento }: PalabrasDeVerso, verso: number): Fragmento[] {
  const sonidos = palabras.map(({ silabas }) => silabas.map(({ fonemas }) => fonemas).join(''));
  const fragmentos: Fragmento[] = [];

  palabras.forEach((palabra, primera) => {
    for (let cantidad = 1; cantidad <= MAXIMO_DE_PALABRAS; cantidad += 1) {
      const ultima = primera + cantidad - 1;
      const final = palabras[ultima];
      if (final === undefined) return;
      const propios = sonidos.slice(primera, ultima + 1);
      const consonantes = propios.flatMap(consonantesDe);
      if (consonantes.length < MINIMO_COMPARTIDAS) continue;
      fragmentos.push({
        verso,
        primera,
        ultima,
        inicio: palabra.inicio + desplazamiento,
        fin: final.fin + desplazamiento,
        consonantes,
        cuenta: contar(consonantes),
        sonidos: propios,
      });
    }
  });

  return fragmentos;
}

function seSolapan(a: Fragmento, b: Fragmento): boolean {
  return a.verso === b.verso && a.primera <= b.ultima && b.primera <= a.ultima;
}

function emparejar(a: Fragmento, b: Fragmento): Pareja | null {
  if (seSolapan(a, b)) return null;
  // Repetir una palabra no es un eco.
  if (a.sonidos.some((sonido) => b.sonidos.includes(sonido))) return null;

  let compartidas = 0;
  for (const [consonante, veces] of a.cuenta) {
    compartidas += Math.min(veces, b.cuenta.get(consonante) ?? 0);
  }
  const proporcion = compartidas / Math.max(a.consonantes.length, b.consonantes.length);
  if (compartidas < MINIMO_COMPARTIDAS || proporcion < PROPORCION_MINIMA) return null;
  return { a, b, compartidas, proporcion };
}

/** Parejas posibles dentro de cada verso y entre versos vecinos, sin contar los vacíos. */
function buscarParejas(
  versos: readonly PalabrasDeVerso[],
  porVerso: readonly (readonly Fragmento[])[],
): Pareja[] {
  const conPalabras = porVerso.filter((_, verso) => (versos[verso]?.palabras.length ?? 0) > 0);
  const parejas: Pareja[] = [];

  conPalabras.forEach((propios, orden) => {
    const vecinos = conPalabras[orden + 1] ?? [];
    propios.forEach((a, indice) => {
      for (const b of [...propios.slice(indice + 1), ...vecinos]) {
        const pareja = emparejar(a, b);
        if (pareja !== null) parejas.push(pareja);
      }
    });
  });

  return parejas.sort(
    (una, otra) => otra.compartidas - una.compartidas || otra.proporcion - una.proporcion,
  );
}

/**
 * Detecta los ecos de consonantes: fragmentos cercanos que repiten casi las mismas
 * consonantes, en cualquier orden. Devuelve los de cada verso, en orden y sin solaparse.
 */
export function detectarEcos(versos: readonly PalabrasDeVerso[]): EcoConsonantico[][] {
  const porVerso = versos.map(fragmentosDe);
  // Cada fragmento elegido apunta a otro de su mismo eco; el que se apunta a sí mismo lo representa.
  const padres = new Map<Fragmento, Fragmento>();
  const elegidos = versos.map((): Fragmento[] => []);

  const representante = (fragmento: Fragmento): Fragmento => {
    const padre = padres.get(fragmento) ?? fragmento;
    return padre === fragmento ? fragmento : representante(padre);
  };
  const cabe = (fragmento: Fragmento): boolean =>
    padres.has(fragmento) ||
    !(elegidos[fragmento.verso] ?? []).some((otro) => seSolapan(otro, fragmento));
  const elegir = (fragmento: Fragmento): void => {
    if (padres.has(fragmento)) return;
    padres.set(fragmento, fragmento);
    elegidos[fragmento.verso]?.push(fragmento);
  };

  // Las mejores parejas eligen primero; las que pisan a una ya elegida se descartan.
  for (const { a, b } of buscarParejas(versos, porVerso)) {
    if (!cabe(a) || !cabe(b)) continue;
    elegir(a);
    elegir(b);
    padres.set(representante(b), representante(a));
  }

  const ids = new Map<Fragmento, number>();
  return elegidos.map((fragmentos) =>
    fragmentos
      .sort((uno, otro) => uno.primera - otro.primera)
      .map((fragmento): EcoConsonantico => {
        const raiz = representante(fragmento);
        const idEco = ids.get(raiz) ?? ids.size + 1;
        ids.set(raiz, idEco);
        return {
          idEco,
          consonantes: fragmento.consonantes.join('-'),
          inicio: fragmento.inicio,
          fin: fragmento.fin,
        };
      }),
  );
}
