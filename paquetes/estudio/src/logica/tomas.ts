import type { BeatDeToma } from '../almacen/tipos';
import { formatear } from './entradas-del-reproductor';
import type { AjustesDeRitmo } from './transporte';

export type ParecidoDelBeat = 'igual' | 'otrosAjustes' | 'otraPista';

/** El signo no debe quedar solo en la línea siguiente. */
const ESPACIO_FIJO = '\u00a0';

/** Lo que cambia cómo suena el beat, en una forma que se puede comparar. */
function huellaDe({ pista, ajustes }: BeatDeToma): string {
  const { bpm, compas, primerTiempo, velocidad, tono, loopActivo, loop }: AjustesDeRitmo = ajustes;
  const comun = [bpm, compas.pulsos, compas.figura];
  if (pista === null) return comun.join(' ');
  const region = loopActivo ? [loop.compasInicial, loop.compases] : [];
  return [...comun, primerTiempo, velocidad, tono, ...region].join(' ');
}

/** Segundos. Cada navegador recorta distinto el silencio de los extremos de un MP3. */
const DIFERENCIA_DE_LECTURA = 0.1;

function esLaMismaPista(una: BeatDeToma['pista'], otra: BeatDeToma['pista']): boolean {
  if (una === null || otra === null) return una === otra;
  const diferencia = Math.abs(una.duracion - otra.duracion);
  return una.nombre === otra.nombre && diferencia <= DIFERENCIA_DE_LECTURA;
}

/** Si el beat de ahora sirve para volver a oír lo que se grabó sobre otro. */
export function compararBeats(grabado: BeatDeToma, actual: BeatDeToma): ParecidoDelBeat {
  if (!esLaMismaPista(grabado.pista, actual.pista)) return 'otraPista';
  return huellaDe(grabado) === huellaDe(actual) ? 'igual' : 'otrosAjustes';
}

export function describirBeat({ pista, ajustes }: BeatDeToma): string {
  const { bpm, compas, velocidad, tono } = ajustes;
  const partes = [
    pista?.nombre ?? 'Beat sintetizado',
    `${formatear(bpm, 1)} BPM en ${compas.pulsos}/${compas.figura}`,
  ];
  if (pista !== null && velocidad !== 1) {
    partes.push(`velocidad ${Math.round(velocidad * 100)}${ESPACIO_FIJO}%`);
  }
  if (pista !== null && tono !== 0) partes.push(`tono ${tono > 0 ? '+' : ''}${tono}`);
  return partes.join(', ');
}

const dosCifras = (valor: number) => String(valor).padStart(2, '0');

export function formatearDuracion(segundos: number): string {
  const enteros = Math.floor(segundos);
  return `${Math.floor(enteros / 60)}:${dosCifras(enteros % 60)}`;
}

const NO_ADMITIDOS = /[\\/:*?"<>|\p{Cc}]+/gu;

/** Nombre del archivo exportado, con la fecha de la toma para no confundir dos. */
export function nombreDeMezcla(titulo: string, grabadaEn: string): string {
  const limpio = titulo.replace(NO_ADMITIDOS, ' ').replace(/\s+/g, ' ').trim();
  const fecha = new Date(grabadaEn);
  const dia = [fecha.getFullYear(), fecha.getMonth() + 1, fecha.getDate()].map(dosCifras).join('-');
  const hora = [fecha.getHours(), fecha.getMinutes(), fecha.getSeconds()].map(dosCifras).join('-');
  return `${limpio === '' ? 'Toma' : limpio} - ${dia} ${hora}.wav`;
}
