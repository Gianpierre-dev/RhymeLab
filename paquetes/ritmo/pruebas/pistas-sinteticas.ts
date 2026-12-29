import {
  crearRejilla,
  patronDeBeat,
  tiempoDeCompas,
  type Compas,
  type Instrumento,
} from '../src/index';
import { crearAzar } from './azar';

export const FRECUENCIA_DE_MUESTREO = 44_100;

export type EstiloDePista = 'clics' | 'bombos' | 'beat' | 'sincopado';

export interface DefinicionDePista {
  readonly estilo: EstiloDePista;
  readonly bpm: number;
  readonly primerTiempo: number;
  readonly compas: Compas;
  /** Duración en segundos. */
  readonly duracion: number;
  /** Amplitud del ruido de fondo. */
  readonly ruido: number;
  readonly semilla: number;
  readonly frecuenciaDeMuestreo?: number;
}

type Sonido = 'clic' | Instrumento;

interface Golpe {
  readonly sonido: Sonido;
  readonly tiempo: number;
}

const DURACION_DE_SONIDO: Record<Sonido, number> = { clic: 0.02, bombo: 0.25, caja: 0.15, hihat: 0.04 };

/** Amplitud de un sonido a los `t` segundos de empezar. */
function muestraDe(sonido: Sonido, t: number, azar: () => number): number {
  const ruido = azar() * 2 - 1;
  if (sonido === 'clic') return 0.7 * Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-t / 0.004);
  if (sonido === 'hihat') return 0.2 * ruido * Math.exp(-t / 0.012);
  if (sonido === 'caja') {
    return (0.3 * ruido + 0.3 * Math.sin(2 * Math.PI * 190 * t)) * Math.exp(-t / 0.05);
  }
  // Bombo: barrido de 130 Hz a 50 Hz.
  const fase = 2 * Math.PI * (50 * t + 80 * 0.03 * (1 - Math.exp(-t / 0.03)));
  return 0.8 * Math.sin(fase) * Math.exp(-t / 0.09);
}

interface GolpeEnCompas {
  readonly sonido: Sonido;
  /** En pulsos desde el inicio del compás. */
  readonly posicion: number;
}

/** Bombo fuera de los pulsos, como en un beat de rap habitual en 4/4. */
const PATRON_SINCOPADO: readonly GolpeEnCompas[] = [
  ...[0, 0.75, 2.5].map((posicion) => ({ sonido: 'bombo' as const, posicion })),
  ...[1, 3].map((posicion) => ({ sonido: 'caja' as const, posicion })),
  ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((posicion) => ({ sonido: 'hihat' as const, posicion })),
];

function patronDe(estilo: EstiloDePista, compas: Compas): readonly GolpeEnCompas[] {
  if (estilo === 'sincopado') return PATRON_SINCOPADO;
  if (estilo === 'beat') {
    return patronDeBeat(compas).map(({ instrumento, pulso, desfase }) => ({
      sonido: instrumento,
      posicion: pulso + desfase,
    }));
  }
  const sonido = estilo === 'clics' ? 'clic' : 'bombo';
  return Array.from({ length: compas.pulsos }, (_, posicion) => ({ sonido, posicion }));
}

function golpesDe({ estilo, bpm, primerTiempo, compas, duracion }: DefinicionDePista): Golpe[] {
  const rejilla = crearRejilla({ bpm, compas, primerTiempo });
  const patron = patronDe(estilo, compas);

  const compases = Math.ceil((duracion - primerTiempo) / rejilla.duracionDeCompas);
  return Array.from({ length: compases }, (_, i) =>
    patron.map(({ sonido, posicion }) => ({
      sonido,
      tiempo: tiempoDeCompas(rejilla, i) + posicion * rejilla.duracionDePulso,
    })),
  ).flat();
}

export function sintetizarPista(definicion: DefinicionDePista): Float32Array {
  const frecuencia = definicion.frecuenciaDeMuestreo ?? FRECUENCIA_DE_MUESTREO;
  const azar = crearAzar(definicion.semilla);
  const muestras = Float32Array.from(
    { length: Math.round(definicion.duracion * frecuencia) },
    () => (azar() * 2 - 1) * definicion.ruido,
  );

  for (const { sonido, tiempo } of golpesDe(definicion)) {
    const desde = Math.ceil(tiempo * frecuencia);
    const hasta = Math.min(muestras.length, desde + DURACION_DE_SONIDO[sonido] * frecuencia);
    for (let i = desde; i < hasta; i += 1) {
      muestras[i] = (muestras[i] ?? 0) + muestraDe(sonido, i / frecuencia - tiempo, azar);
    }
  }
  return muestras;
}
