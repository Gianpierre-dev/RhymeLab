import type { DatosDeLetra, DatosDeLibreta } from '@rhymelab/contratos';
import type { ArchivoGuardado, DatosDePista, DatosDeToma } from '../src/almacen/tipos';
import { AJUSTES_DE_RITMO_INICIALES } from '../src/logica/transporte';

export const LIBRETA_ID = '11111111-1111-4111-8111-111111111111';
export const LETRA_ID = '33333333-3333-4333-8333-333333333333';
export const PISTA_ID = '55555555-5555-4555-8555-555555555555';
export const TOMA_ID = '77777777-7777-4777-8777-777777777777';
export const ARCHIVO_ID = '99999999-9999-4999-8999-999999999999';
export const OTRO_ARCHIVO_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

export const LIBRETA: DatosDeLibreta = { nombre: 'Barrio', pronunciaciones: [] };
export const LETRA: DatosDeLetra = {
  libretaId: LIBRETA_ID,
  titulo: 'Estreno',
  texto: 'mente frágil',
  rimasManuales: [],
  acentosForzados: [],
  copiaDe: null,
};
export const PISTA: DatosDePista = {
  nombre: 'beat.wav',
  archivo: new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'audio/wav' }),
  duracionSegundos: 61.5,
  bpm: 93.5,
  compas: { pulsos: 6, figura: 8 },
  primerTiempo: 0.37,
};
export const TOMA: DatosDeToma = {
  letraId: LETRA_ID,
  audio: new Blob([new Uint8Array([82, 73, 70])], { type: 'audio/wav' }),
  duracionSegundos: 12.5,
  inicioDePista: 0.37,
  latencia: 0.042,
  desfase: -1,
  beat: { pista: { nombre: 'beat.wav', duracion: 61.5 }, ajustes: AJUSTES_DE_RITMO_INICIALES },
  grabadaEn: '2026-12-29T10:00:00.000Z',
};

/** Una pista que nadie respaldó todavía. */
export const ARCHIVO_LOCAL: ArchivoGuardado = {
  recurso: 'pistas',
  id: PISTA_ID,
  nombre: PISTA.nombre,
  archivo: PISTA.archivo,
  archivoId: null,
  duracionSegundos: 61.5,
  registrado: false,
  detenido: null,
  subidaEmpezada: null,
  rechazos: 0,
};

export const bytesDe = async (archivo: Blob | null | undefined): Promise<number[]> => [
  ...new Uint8Array((await archivo?.arrayBuffer()) ?? new ArrayBuffer()),
];

/** Deja correr todo lo que ya puede correr. */
export async function asentar(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise((cumplir) => setImmediate(cumplir));
}
