import { AsignadorDeTramos, type RangoDeSilabas, type TramoAsignado } from './asignacion-de-tramos';
import { buscarRimas } from './busqueda-de-rimas';
import { esTramoFinal, type VersoDeRima } from './comparacion-de-tramos';
import { repartirEnRamas, type ParteEnSilabas } from './ramas-de-rima';
import type { ParteDeTramo, Rango, Silaba, Tolerancia, TramoRima } from './tipos';
import type { OrigenDeSilaba } from './verso';

export interface OpcionesDeRima {
  readonly tolerancia: Tolerancia;
  readonly alcanceVersos: number | 'todo';
  readonly rimasManuales: readonly (readonly Rango[])[];
}

/** Sílabas de una línea, con posiciones sobre el texto completo. */
export interface LineaConSilabas {
  readonly silabas: readonly Silaba[];
  readonly origenes: readonly OrigenDeSilaba[];
}

export function crearVersoDeRima(
  orden: number,
  silabas: readonly Silaba[],
  origenes: readonly OrigenDeSilaba[],
): VersoDeRima {
  const ultimaTonica = silabas.findLastIndex(({ tonica }) => tonica);
  return { orden, silabas, origenes, ultimaTonica };
}

/** Sílabas del verso que toca un rango del texto, o `null` si no toca ninguna. */
export function silabasEnRango(verso: VersoDeRima, { inicio, fin }: Rango): RangoDeSilabas | null {
  const toca = (silaba: Silaba) => silaba.inicio < fin && silaba.fin > inicio;
  const primera = verso.silabas.findIndex(toca);
  if (primera < 0) return null;

  let limite = verso.silabas.findLastIndex(toca) + 1;
  // Al deletrear una sigla, las sílabas sin letras propias siguen a la de su letra.
  for (let i = limite; i < verso.silabas.length; i += 1) {
    const silaba = verso.silabas[i];
    if (silaba === undefined || silaba.inicio !== silaba.fin) break;
    limite = i + 1;
  }
  return { verso, inicio: primera, fin: limite };
}

/** Pasa las partes a posiciones del texto. El espacio entre dos queda en la primera. */
function ubicarPartes(tramo: TramoAsignado, partes: readonly ParteEnSilabas[]): ParteDeTramo[] {
  const { silabas } = tramo.verso;
  const finDelTramo = silabas[tramo.fin - 1]?.fin ?? 0;
  return partes
    .map(({ idRama, inicio, fin }) => ({
      idRama,
      inicio: silabas[inicio]?.inicio ?? 0,
      fin: fin < tramo.fin ? (silabas[fin]?.inicio ?? finDelTramo) : finDelTramo,
    }))
    .filter((parte) => parte.inicio < parte.fin);
}

function describirTramo(
  tramo: TramoAsignado,
  idGrupo: number,
  partes: readonly ParteEnSilabas[],
): TramoRima {
  const { verso, inicio, fin } = tramo;
  const silabas = verso.silabas.slice(inicio, fin);
  return {
    idGrupo,
    partes: ubicarPartes(tramo, partes),
    tipo: tramo.consonante ? 'consonante' : 'asonante',
    coincidencia: tramo.exacta ? 'exacta' : 'aproximada',
    origen: tramo.origen,
    cantidadSilabas: silabas.length,
    esFinal: esTramoFinal(verso, inicio, fin),
    esqueleto: silabas.map(({ nucleo }) => nucleo).join('-'),
    inicio: silabas[0]?.inicio ?? 0,
    fin: silabas.at(-1)?.fin ?? 0,
  };
}

/** Tramos de rima de cada línea, en el mismo orden que las líneas. */
export function detectarTramos(
  lineas: readonly LineaConSilabas[],
  { tolerancia, alcanceVersos, rimasManuales }: OpcionesDeRima,
): TramoRima[][] {
  const tramosPorLinea: TramoRima[][] = lineas.map(() => []);
  const conSilabas = lineas.flatMap(({ silabas }, linea) => (silabas.length > 0 ? [linea] : []));
  const versos = conSilabas.map((linea, orden): VersoDeRima => {
    const { silabas = [], origenes = [] } = lineas[linea] ?? {};
    return crearVersoDeRima(orden, silabas, origenes);
  });

  const asignador = new AsignadorDeTramos(versos, tolerancia);
  for (const conjunto of rimasManuales) {
    asignador.asignarManual(
      conjunto.flatMap((rango) => versos.flatMap((verso) => silabasEnRango(verso, rango) ?? [])),
    );
  }
  const alcance = alcanceVersos === 'todo' ? Infinity : alcanceVersos;
  asignador.asignarDetectados(buscarRimas(versos, tolerancia, alcance));

  const asignados = asignador.resultado();
  const partes = repartirEnRamas(asignados, tolerancia);
  asignados.forEach(({ tramo, idGrupo }, indice) => {
    const linea = conSilabas[tramo.verso.orden];
    if (linea === undefined) return;
    tramosPorLinea[linea]?.push(describirTramo(tramo, idGrupo, partes[indice] ?? []));
  });
  return tramosPorLinea;
}
