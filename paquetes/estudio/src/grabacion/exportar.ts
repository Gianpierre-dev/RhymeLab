import { codificarWav, entradaDeVoz, eventosEntre, mezclar } from '@rhymelab/ritmo';
import type { DatosDeToma } from '../almacen/tipos';
import { VozDeBeat } from '../audio/voz-de-beat';
import { VozDirecta } from '../audio/voz-directa';
import type { OyenteDeRitmo } from '../logica/planificador';
import { crearTramo, necesitaEstirar } from '../logica/transporte';

const CANALES = 2;
/** Segundos de ventaja para el módulo de velocidad y tono, que no suena bien al instante. */
const MARGEN_AL_ESTIRAR = 0.5;

export interface OpcionesDeExportacion {
  /** La pista sobre la que se grabó; `null` con el beat sintetizado. */
  readonly pista: AudioBuffer | null;
  readonly frecuencia: number;
  readonly volumenDeVoz: number;
  readonly volumenDeBeat: number;
}

async function crearVoz(
  contexto: OfflineAudioContext,
  pista: AudioBuffer | null,
  estirar: boolean,
): Promise<OyenteDeRitmo> {
  if (pista === null) return new VozDeBeat(contexto, contexto.destination);
  if (!estirar) return new VozDirecta(contexto, contexto.destination, pista);
  const { VozEstirada } = await import('../audio/voz-estirada');
  const voz = await VozEstirada.crear(contexto, contexto.destination);
  await voz.usarPista(pista);
  return voz;
}

/** El beat de la toma, con los ajustes con que se grabó, sin esperar a que suene. */
async function renderizarBeat(
  { beat, inicioDePista }: DatosDeToma,
  { pista, frecuencia }: OpcionesDeExportacion,
  duracion: number,
): Promise<Float32Array[]> {
  const estirar = pista !== null && necesitaEstirar(beat.ajustes);
  const margen = estirar ? MARGEN_AL_ESTIRAR : 0;
  const cuadros = Math.max(1, Math.ceil((margen + duracion) * frecuencia));
  const contexto = new OfflineAudioContext(CANALES, cuadros, frecuencia);
  const voz = await crearVoz(contexto, pista, estirar);

  const origen = { reproduccion: margen, pista: inicioDePista };
  const tramo = crearTramo(beat.ajustes, pista?.duration ?? null, origen);
  const fin = Math.min(margen + duracion, tramo.fin ?? Infinity);
  voz.empezar?.(tramo);
  voz.programar(eventosEntre(tramo.reproduccion, margen, fin));

  const render = await contexto.startRendering();
  return Array.from({ length: CANALES }, (_, canal) =>
    render.getChannelData(canal).subarray(Math.round(margen * frecuencia)),
  );
}

/** WAV estéreo con la voz sobre el beat, alineados como al escucharlos. */
export async function exportarMezcla(
  toma: DatosDeToma,
  opciones: OpcionesDeExportacion,
): Promise<Blob> {
  const { frecuencia, volumenDeVoz, volumenDeBeat } = opciones;
  if (toma.audio === null) throw new Error('Su audio todavía se está descargando.');
  const lector = new OfflineAudioContext(1, 1, frecuencia);
  const audio = await lector.decodeAudioData(await toma.audio.arrayBuffer());
  const { latencia } = toma;
  const entrada = entradaDeVoz({ inicioDeCaptura: 0, inicioDelBeat: 0, latencia });
  const duracion = Math.max(0, audio.duration - entrada.desde) + entrada.espera;

  const beat = await renderizarBeat(toma, opciones, duracion);
  const voz = audio.getChannelData(0);
  const canales = mezclar({ beat, voz, entrada, frecuencia, volumenDeVoz, volumenDeBeat });
  return new Blob([codificarWav(canales, frecuencia)], { type: 'audio/wav' });
}

export function descargar(archivo: Blob, nombre: string): void {
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  // El navegador todavía lo está leyendo cuando `click` termina.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
