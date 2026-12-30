import type { Instrumento } from '@rhymelab/ritmo';
import type { Golpe } from '../logica/golpes';

/** Sonido ya programado, que todavía se puede callar. */
export interface SonidoProgramado {
  readonly tiempo: number;
  callar(): void;
}

const SILENCIO = 0.0001;
const DURACION: Record<Instrumento, number> = { bombo: 0.35, caja: 0.18, hihat: 0.05 };

export function crearRuido(contexto: BaseAudioContext): AudioBuffer {
  const duracion = DURACION.caja * contexto.sampleRate;
  const buffer = contexto.createBuffer(1, Math.ceil(duracion), contexto.sampleRate);
  const muestras = buffer.getChannelData(0);
  for (let i = 0; i < muestras.length; i += 1) muestras[i] = Math.random() * 2 - 1;
  return buffer;
}

interface Taller {
  readonly contexto: BaseAudioContext;
  readonly ruido: AudioBuffer;
  readonly destino: AudioNode;
}

/** Volumen que parte del golpe y se apaga. */
function crearCaida({ contexto, destino }: Taller, golpe: Golpe, nivel: number): GainNode {
  const caida = contexto.createGain();
  const { gain } = caida;
  gain.setValueAtTime(golpe.intensidad * nivel, golpe.tiempo);
  gain.exponentialRampToValueAtTime(SILENCIO, golpe.tiempo + DURACION[golpe.instrumento]);
  caida.connect(destino);
  return caida;
}

function crearTono(
  taller: Taller,
  golpe: Golpe,
  { desde, hasta, nivel }: { desde: number; hasta: number; nivel: number },
): AudioScheduledSourceNode {
  const oscilador = taller.contexto.createOscillator();
  oscilador.frequency.setValueAtTime(desde, golpe.tiempo);
  oscilador.frequency.exponentialRampToValueAtTime(hasta, golpe.tiempo + 0.08);
  oscilador.connect(crearCaida(taller, golpe, nivel));
  return oscilador;
}

function crearSoplo(
  taller: Taller,
  golpe: Golpe,
  { corte, nivel }: { corte: number; nivel: number },
): AudioScheduledSourceNode {
  const fuente = taller.contexto.createBufferSource();
  fuente.buffer = taller.ruido;
  const filtro = taller.contexto.createBiquadFilter();
  filtro.type = 'highpass';
  filtro.frequency.value = corte;
  fuente.connect(filtro).connect(crearCaida(taller, golpe, nivel));
  return fuente;
}

const FUENTES: Record<
  Instrumento,
  (taller: Taller, golpe: Golpe) => readonly AudioScheduledSourceNode[]
> = {
  // Con el hi-hat encima no llega a 1: no satura.
  bombo: (taller, golpe) => [crearTono(taller, golpe, { desde: 140, hasta: 48, nivel: 0.75 })],
  caja: (taller, golpe) => [
    crearTono(taller, golpe, { desde: 240, hasta: 180, nivel: 0.35 }),
    crearSoplo(taller, golpe, { corte: 1200, nivel: 0.45 }),
  ],
  hihat: (taller, golpe) => [crearSoplo(taller, golpe, { corte: 7000, nivel: 0.35 })],
};

export function programarGolpe(taller: Taller, golpe: Golpe): SonidoProgramado {
  const fuentes = FUENTES[golpe.instrumento](taller, golpe);
  for (const fuente of fuentes) {
    fuente.start(golpe.tiempo);
    fuente.stop(golpe.tiempo + DURACION[golpe.instrumento]);
  }
  return {
    tiempo: golpe.tiempo,
    callar: () => fuentes.forEach((fuente) => fuente.disconnect()),
  };
}
