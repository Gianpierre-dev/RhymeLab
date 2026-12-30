import { regionDeLoop, type Reproduccion } from '@rhymelab/ritmo';

/** Parte de la pista que suena de corrido, a velocidad original. En segundos. */
export interface Trozo {
  /** Instante del reloj de audio. */
  readonly cuando: number;
  /** Punto de la pista. */
  readonly desde: number;
  readonly duracion: number;
}

function cortar(cuando: number, desde: number, hasta: number): Trozo | null {
  return hasta > desde ? { cuando, desde, duracion: hasta - desde } : null;
}

/** Desde el origen hasta la primera vuelta del loop o, sin loop, hasta el final. */
export function trozoInicial(
  { rejilla, loop, origen }: Reproduccion,
  duracionDePista: number,
): Trozo | null {
  const fin = loop === undefined ? duracionDePista : regionDeLoop(rejilla, loop).fin;
  return cortar(origen.reproduccion, origen.pista, Math.min(fin, duracionDePista));
}

/** Una pasada completa del loop. */
export function trozoDeVuelta(
  { rejilla, loop }: Reproduccion,
  cuando: number,
  duracionDePista: number,
): Trozo | null {
  if (loop === undefined) return null;
  const { inicio, fin } = regionDeLoop(rejilla, loop);
  return cortar(cuando, inicio, Math.min(fin, duracionDePista));
}

/** Si el trozo ya debía estar sonando, entra por donde iría: tarde, pero en su lugar. */
export function ponerseAlDia(trozo: Trozo, ahora: number): Trozo | null {
  const atraso = ahora - trozo.cuando;
  if (atraso <= 0) return trozo;
  return cortar(ahora, trozo.desde + atraso, trozo.desde + trozo.duracion);
}
