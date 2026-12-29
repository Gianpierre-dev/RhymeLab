import { exigirFinito } from './validacion';

/** Pulsaciones de la serie en curso, en segundos y en orden. */
export interface TapTempo {
  readonly pulsaciones: readonly number[];
}

export const TAP_VACIO: TapTempo = { pulsaciones: [] };

const PAUSA_QUE_REINICIA = 2;
const INTERVALOS_PROMEDIADOS = 8;

/** Devuelve un acumulador nuevo con la pulsación, o uno reiniciado si hubo una pausa larga. */
export function registrarPulsacion(tap: TapTempo, instante: number): TapTempo {
  exigirFinito(instante, 'el instante de la pulsación');
  const ultima = tap.pulsaciones.at(-1);
  if (ultima === undefined || instante - ultima > PAUSA_QUE_REINICIA) {
    return { pulsaciones: [instante] };
  }
  if (instante < ultima) {
    throw new RangeError(`La pulsación en ${instante} s es anterior a la última, en ${ultima} s.`);
  }
  // Dos eventos con el mismo reloj no forman un intervalo.
  if (instante === ultima) return tap;
  return { pulsaciones: [...tap.pulsaciones, instante].slice(-(INTERVALOS_PROMEDIADOS + 1)) };
}

/** BPM según el promedio de los últimos intervalos; `undefined` si aún no hay ninguno. */
export function bpmDeTap({ pulsaciones }: TapTempo): number | undefined {
  const primera = pulsaciones[0];
  const ultima = pulsaciones.at(-1);
  if (primera === undefined || ultima === undefined || pulsaciones.length < 2) return undefined;
  return (60 * (pulsaciones.length - 1)) / (ultima - primera);
}
