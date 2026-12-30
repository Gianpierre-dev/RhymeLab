import {
  posicionEn,
  type EventoDeRitmo,
  type GolpeDePatron,
  type Instrumento,
  type Reproduccion,
} from '@rhymelab/ritmo';

export interface Golpe {
  readonly instrumento: Instrumento;
  /** Instante del reloj de audio. */
  readonly tiempo: number;
  /** De 0 a 1. */
  readonly intensidad: number;
}

type Patron = readonly GolpeDePatron[];

/** Golpes del patrón que corresponden a los pulsos recibidos, en orden. */
export function golpesDe(patron: Patron, eventos: readonly EventoDeRitmo[]): Golpe[] {
  return eventos.flatMap((evento) => {
    if (evento.tipo !== 'pulso') return [];
    return patron
      .filter(({ pulso }) => pulso === evento.pulso)
      .map(({ instrumento, desfase, intensidad }) => ({
        instrumento,
        tiempo: evento.tiempo + desfase * evento.duracion,
        intensidad,
      }));
  });
}

/** Lo que falta del pulso en curso cuando se empieza a mitad de él: su evento ya pasó. */
export function golpesPendientes(
  patron: Patron,
  { rejilla, origen, velocidad }: Reproduccion,
): Golpe[] {
  const actual = posicionEn(rejilla, origen.pista);
  if (actual.fraccion === 0) return [];

  const duracion = rejilla.duracionDePulso / velocidad;
  return patron
    .filter(({ pulso, desfase }) => pulso === actual.pulso && desfase > actual.fraccion)
    .map(({ instrumento, desfase, intensidad }) => ({
      instrumento,
      tiempo: origen.reproduccion + (desfase - actual.fraccion) * duracion,
      intensidad,
    }));
}
