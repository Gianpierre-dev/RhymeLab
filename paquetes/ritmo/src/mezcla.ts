import type { EntradaDeVoz } from './alineacion';

export interface DefinicionDeMezcla {
  /** Uno o dos canales. */
  readonly beat: readonly Float32Array[];
  readonly voz: Float32Array;
  readonly entrada: EntradaDeVoz;
  readonly frecuencia: number;
  /** De 0 en adelante; 1 deja el sonido como está. */
  readonly volumenDeVoz: number;
  readonly volumenDeBeat: number;
}

/** Pico más alto que se admite, apenas por debajo del tope del archivo. */
const TECHO = 0.99;

function exigirVolumen(volumen: number): void {
  if (volumen >= 0 && volumen < Infinity) return;
  throw new RangeError(`El volumen ${volumen} no es válido. Debe ser 0 o más.`);
}

function picoDe(canales: readonly Float32Array[]): number {
  let pico = 0;
  for (const canal of canales) {
    for (const muestra of canal) pico = Math.max(pico, Math.abs(muestra));
  }
  return pico;
}

/** Baja todo por igual si algo pasa del techo: recortar solo los picos distorsiona. */
function limitar(canales: readonly Float32Array[]): void {
  const pico = picoDe(canales);
  if (pico <= TECHO) return;
  for (const canal of canales) {
    for (let i = 0; i < canal.length; i += 1) canal[i] = ((canal[i] ?? 0) * TECHO) / pico;
  }
}

/** Mezcla estéreo del beat con la voz al centro. Dura lo que el más largo de los dos. */
export function mezclar(definicion: DefinicionDeMezcla): [Float32Array, Float32Array] {
  const { beat, voz, entrada, frecuencia, volumenDeVoz, volumenDeBeat } = definicion;
  exigirVolumen(volumenDeVoz);
  exigirVolumen(volumenDeBeat);

  const util = voz.subarray(Math.round(entrada.desde * frecuencia));
  const espera = Math.round(entrada.espera * frecuencia);
  const largo = Math.max(beat[0]?.length ?? 0, espera + util.length);

  const mezclarCanal = (delBeat: Float32Array | undefined) => {
    const canal = new Float32Array(largo);
    delBeat?.forEach((muestra, i) => (canal[i] = muestra * volumenDeBeat));
    util.forEach((muestra, i) => (canal[espera + i] = (canal[espera + i] ?? 0) + muestra * volumenDeVoz));
    return canal;
  };
  const canales: [Float32Array, Float32Array] = [
    mezclarCanal(beat[0]),
    mezclarCanal(beat[1] ?? beat[0]),
  ];
  limitar(canales);
  return canales;
}
