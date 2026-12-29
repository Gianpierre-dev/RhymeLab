import type { ChangeDesc } from '@codemirror/state';
import type { AcentoForzado, Rango } from '@rhymelab/motor';
import { seSolapan, trasladarRangos, unirRangos } from './rangos';

/** Lo que el usuario corrigió en puntos concretos de la letra. */
export interface Correcciones {
  /** Conjuntos de fragmentos que riman entre sí. */
  readonly rimas: readonly (readonly Rango[])[];
  readonly acentos: readonly AcentoForzado[];
}

export const SIN_CORRECCIONES: Correcciones = { rimas: [], acentos: [] };

const MINIMO_DE_FRAGMENTOS = 2;
const LETRA_O_NUMERO = /[\p{L}\p{N}]/u;

function conRimas(previas: Correcciones, rimas: readonly (readonly Rango[])[]): Correcciones {
  return {
    ...previas,
    rimas: rimas.filter((conjunto) => conjunto.length >= MINIMO_DE_FRAGMENTOS),
  };
}

/** Mueve las correcciones con el texto y descarta las que pierden su contenido. */
export function trasladarCorrecciones(previas: Correcciones, cambios: ChangeDesc): Correcciones {
  if (cambios.empty) return previas;
  return conRimas(
    { ...previas, acentos: trasladarRangos(previas.acentos, cambios) },
    previas.rimas.map((conjunto) => trasladarRangos(conjunto, cambios)),
  );
}

/** Indica si hay al menos dos fragmentos distintos con algo que pueda rimar. */
export function sePuedeMarcar(texto: string, fragmentos: readonly Rango[]): boolean {
  const conSonido = unirRangos(fragmentos).filter(({ inicio, fin }) =>
    LETRA_O_NUMERO.test(texto.slice(inicio, fin)),
  );
  return conSonido.length >= MINIMO_DE_FRAGMENTOS;
}

/**
 * Marca los fragmentos como rima entre sí. Rimar es transitivo: si alguno pisa un
 * fragmento ya marcado, lo reemplaza y su conjunto se une al nuevo.
 */
export function marcarComoRima(previas: Correcciones, fragmentos: readonly Rango[]): Correcciones {
  const nuevos = unirRangos(fragmentos);
  const pisa = (rango: Rango) => nuevos.some((nuevo) => seSolapan(rango, nuevo));
  const ajenas = previas.rimas.filter((conjunto) => !conjunto.some(pisa));
  const heredados = previas.rimas
    .filter((conjunto) => conjunto.some(pisa))
    .flat()
    .filter((rango) => !pisa(rango));

  return conRimas(previas, [...ajenas, unirRangos([...heredados, ...nuevos])]);
}

/** Un cursor sin selección toca un rango también desde sus bordes. */
function toca({ inicio, fin }: Rango, rango: Rango): boolean {
  if (inicio === fin) return inicio >= rango.inicio && inicio <= rango.fin;
  return seSolapan({ inicio, fin }, rango);
}

export function hayRimaManual({ rimas }: Correcciones, fragmentos: readonly Rango[]): boolean {
  return rimas.flat().some((rango) => fragmentos.some((fragmento) => toca(fragmento, rango)));
}

/** Saca de sus rimas los fragmentos tocados. Un conjunto con uno solo se elimina. */
export function quitarRima(previas: Correcciones, fragmentos: readonly Rango[]): Correcciones {
  return conRimas(
    previas,
    previas.rimas.map((conjunto) =>
      conjunto.filter((rango) => !fragmentos.some((fragmento) => toca(fragmento, rango))),
    ),
  );
}

export function acentoDe({ acentos }: Correcciones, palabra: Rango): AcentoForzado | undefined {
  return acentos.find(({ inicio, fin }) => inicio === palabra.inicio && fin === palabra.fin);
}

export function quitarAcento(previas: Correcciones, palabra: Rango): Correcciones {
  return { ...previas, acentos: previas.acentos.filter((acento) => !seSolapan(acento, palabra)) };
}

export function forzarAcento(previas: Correcciones, acento: AcentoForzado): Correcciones {
  const { acentos } = quitarAcento(previas, acento);
  return { ...previas, acentos: [...acentos, acento] };
}
