import {
  aTiempoDeReproduccion,
  bpmDeTap,
  crearLoop,
  crearRejilla,
  crearReproduccion,
  NEGRA,
  posicionEn,
  regionDeLoop,
  tiempoDeCompas,
  tiempoDePulso,
  type Compas,
  type Loop,
  type OrigenDeReproduccion,
  type Rejilla,
  type TapTempo,
  type UnidadDelBpm,
} from '@rhymelab/ritmo';
import { BPM_MAS_LENTO, BPM_MAS_RAPIDO } from './entradas-del-reproductor';
import type { Tramo } from './planificador';

/** Lo que el usuario elige en el reproductor. */
export interface AjustesDeRitmo {
  readonly bpm: number;
  readonly compas: Compas;
  /** Segundos de la pista donde cae el primer golpe. */
  readonly primerTiempo: number;
  readonly loopActivo: boolean;
  readonly loop: Loop;
  readonly velocidad: number;
  /** En semitonos. */
  readonly tono: number;
}

export const AJUSTES_DE_RITMO_INICIALES: AjustesDeRitmo = {
  bpm: 90,
  compas: { pulsos: 4, figura: 4 },
  primerTiempo: 0,
  loopActivo: false,
  loop: { compasInicial: 0, compases: 4 },
  velocidad: 1,
  tono: 0,
};

/** En los compases compuestos (6/8, 9/8, 12/8) se siente la negra con puntillo. */
export function unidadDelBpm({ pulsos, figura }: Compas): UnidadDelBpm {
  const esCompuesto = figura === 8 && pulsos > 3 && pulsos % 3 === 0;
  return esCompuesto ? { figura: 4, puntillo: true } : NEGRA;
}

/** Sin pista, el beat sintetizado empieza siempre en su primer golpe. */
export function rejillaDe(
  { bpm, compas, primerTiempo }: AjustesDeRitmo,
  hayPista: boolean,
): Rejilla {
  return crearRejilla({
    bpm,
    compas,
    primerTiempo: hayPista ? primerTiempo : 0,
    unidadDelBpm: unidadDelBpm(compas),
  });
}

/** El loop solo rige si empieza dentro de la pista; si no, sonaría silencio sin fin. */
export function loopVigente(ajustes: AjustesDeRitmo, duracionDePista: number): Loop | undefined {
  if (!ajustes.loopActivo) return undefined;
  const loop = crearLoop(ajustes.loop);
  const { inicio } = regionDeLoop(rejillaDe(ajustes, true), loop);
  return inicio < duracionDePista ? loop : undefined;
}

/** `duracionDePista` es `null` cuando suena el beat sintetizado. */
export function crearTramo(
  ajustes: AjustesDeRitmo,
  duracionDePista: number | null,
  origen: OrigenDeReproduccion,
): Tramo {
  const rejilla = rejillaDe(ajustes, duracionDePista !== null);
  if (duracionDePista === null) {
    return { reproduccion: crearReproduccion({ rejilla, origen }), fin: null, tono: 0 };
  }

  const { velocidad, tono } = ajustes;
  const loop = loopVigente(ajustes, duracionDePista);
  if (loop !== undefined) {
    const reproduccion = crearReproduccion({ rejilla, origen, velocidad, loop });
    return { reproduccion, fin: null, tono };
  }
  const restante = Math.max(0, duracionDePista - origen.pista);
  return {
    reproduccion: crearReproduccion({ rejilla, origen, velocidad }),
    fin: origen.reproduccion + aTiempoDeReproduccion(restante, velocidad),
    tono,
  };
}

/**
 * Punto desde donde seguir cuando cambia la rejilla. La pista no se mueve. El beat conserva
 * su lugar en el compás y, si cambia el tipo de compás, vuelve al inicio del que sonaba.
 */
export function reubicar(
  antes: Rejilla,
  despues: Rejilla,
  hayPista: boolean,
  tiempo: number,
): number {
  if (hayPista) return tiempo;
  const { compas, indiceDePulso, fraccion } = posicionEn(antes, tiempo);
  const mismoCompas =
    antes.compas.pulsos === despues.compas.pulsos && antes.compas.figura === despues.compas.figura;
  return mismoCompas
    ? tiempoDePulso(despues, indiceDePulso) + fraccion * despues.duracionDePulso
    : tiempoDeCompas(despues, compas);
}

export function inicioDelTransporte(
  ajustes: AjustesDeRitmo,
  duracionDePista: number | null,
): number {
  if (duracionDePista === null) return 0;
  const loop = loopVigente(ajustes, duracionDePista);
  return loop === undefined ? 0 : regionDeLoop(rejillaDe(ajustes, true), loop).inicio;
}

export function necesitaEstirar({ velocidad, tono }: AjustesDeRitmo): boolean {
  return velocidad !== 1 || tono !== 0;
}

/** Índice del último compás que empieza antes del final de la pista. */
export function ultimoCompas(rejilla: Rejilla, duracionDePista: number): number {
  const { compas } = posicionEn(rejilla, duracionDePista);
  const empiezaAlFinal = tiempoDeCompas(rejilla, compas) >= duracionDePista;
  return Math.max(0, empiezaAlFinal ? compas - 1 : compas);
}

/** BPM de la pista original: quien marca el pulso lo hace sobre lo que oye. */
export function bpmDesdeTap(tap: TapTempo, velocidad: number): number | undefined {
  const oido = bpmDeTap(tap);
  if (oido === undefined) return undefined;
  const bpm = Math.round((oido / velocidad) * 10) / 10;
  return bpm >= BPM_MAS_LENTO && bpm <= BPM_MAS_RAPIDO ? bpm : undefined;
}
