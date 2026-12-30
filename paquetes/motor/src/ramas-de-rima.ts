import type { TramoAsignado } from './asignacion-de-tramos';
import { claseDeAtona } from './comparacion-de-tramos';
import type { Silaba, Tolerancia } from './tipos';

/** Sílabas `[inicio, fin)` de un tramo que pertenecen a una misma rama. */
export interface ParteEnSilabas {
  readonly idRama: number;
  readonly inicio: number;
  readonly fin: number;
}

/** Número de una rama. Las que se separan de su grupo lo reciben al final. */
interface Rama {
  id: number | null;
}

/** Sílaba de un tramo, contada desde su final, con los tramos que pasan por ella. */
interface Nodo {
  readonly silaba: Silaba;
  readonly hijos: Nodo[];
  cantidad: number;
  rama: Rama;
}

function seParecen(una: Silaba, otra: Silaba, tolerancia: Tolerancia): boolean {
  const mismaVocal = una.nucleo === otra.nucleo;
  if (tolerancia === 'estricta') return mismaVocal && una.tonica === otra.tonica;
  if (mismaVocal) return true;
  if (una.tonica || otra.tonica) return false;
  return claseDeAtona(una.nucleo) === claseDeAtona(otra.nucleo);
}

/** Recorre el tramo desde su final y devuelve sus nodos, del último al primero. */
function insertar(raices: Nodo[], tramo: TramoAsignado, tolerancia: Tolerancia): Nodo[] {
  const camino: Nodo[] = [];
  let hermanos = raices;

  for (let i = tramo.fin - 1; i >= tramo.inicio; i -= 1) {
    const silaba = tramo.verso.silabas[i];
    if (silaba === undefined) break;
    let nodo = hermanos.find((hermano) => seParecen(hermano.silaba, silaba, tolerancia));
    if (nodo === undefined) {
      nodo = { silaba, hijos: [], cantidad: 0, rama: { id: null } };
      hermanos.push(nodo);
    }
    nodo.cantidad += 1;
    camino.push(nodo);
    hermanos = nodo.hijos;
  }

  return camino;
}

/**
 * Entre variantes, la que reúne más tramos sigue en la rama de la que viene; a igual
 * cantidad, la que aparece primero. Las demás abren una rama propia.
 */
function repartir(hermanos: readonly Nodo[], rama: Rama): void {
  let principal: Nodo | undefined;
  for (const hermano of hermanos) {
    if (principal === undefined || hermano.cantidad > principal.cantidad) principal = hermano;
  }
  for (const hermano of hermanos) {
    if (hermano === principal) hermano.rama = rama;
    repartir(hermano.hijos, hermano.rama);
  }
}

function partesDe(tramo: TramoAsignado, camino: readonly Nodo[]): ParteEnSilabas[] {
  const partes: ParteEnSilabas[] = [];
  let inicio = tramo.inicio;

  for (let i = tramo.inicio; i < tramo.fin; i += 1) {
    const rama = camino[tramo.fin - 1 - i]?.rama;
    const siguiente = i + 1 < tramo.fin ? camino[tramo.fin - 2 - i]?.rama : undefined;
    if (rama === siguiente) continue;
    partes.push({ idRama: rama?.id ?? 0, inicio, fin: i + 1 });
    inicio = i + 1;
  }

  return partes;
}

/**
 * Reparte cada tramo en partes según con qué tramos de su grupo coincide. Dos partes de la
 * misma rama coinciden sílaba a sílaba; la rama principal de un grupo lleva su número y las
 * demás, números que siguen al del último grupo, por orden de aparición. Un grupo con rimas
 * marcadas a mano no se reparte. Devuelve las partes de cada tramo, en el orden recibido.
 */
export function repartirEnRamas(
  asignados: readonly { readonly tramo: TramoAsignado; readonly idGrupo: number }[],
  tolerancia: Tolerancia,
): ParteEnSilabas[][] {
  const manuales = new Set<number>();
  for (const { tramo, idGrupo } of asignados) {
    if (tramo.origen === 'manual') manuales.add(idGrupo);
  }

  const raicesPorGrupo = new Map<number, Nodo[]>();
  const caminos = asignados.map(({ tramo, idGrupo }) => {
    if (manuales.has(idGrupo)) return null;
    const raices = raicesPorGrupo.get(idGrupo) ?? [];
    raicesPorGrupo.set(idGrupo, raices);
    return insertar(raices, tramo, tolerancia);
  });
  for (const [idGrupo, raices] of raicesPorGrupo) repartir(raices, { id: idGrupo });

  let ultimoNumero = asignados.reduce((mayor, { idGrupo }) => Math.max(mayor, idGrupo), 0);
  return asignados.map(({ tramo, idGrupo }, indice) => {
    const camino = caminos[indice];
    if (camino === null || camino === undefined) {
      return [{ idRama: idGrupo, inicio: tramo.inicio, fin: tramo.fin }];
    }
    // Las ramas nuevas se numeran al leerlas, de izquierda a derecha.
    for (let i = camino.length - 1; i >= 0; i -= 1) {
      const rama = camino[i]?.rama;
      if (rama !== undefined && rama.id === null) {
        ultimoNumero += 1;
        rama.id = ultimoNumero;
      }
    }
    return partesDe(tramo, camino);
  });
}
