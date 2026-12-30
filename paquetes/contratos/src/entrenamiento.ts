import * as v from 'valibot';
import { esquemaEntero, esquemaFechaRecibida, LIMITES, textoGuardable } from './comun';

export const MODOS_DE_ENTRENAMIENTO = [
  'palabras',
  'conceptos',
  'terminaciones',
  'situaciones',
] as const;
export type ModoDeEntrenamiento = (typeof MODOS_DE_ENTRENAMIENTO)[number];

export const UNIDADES_DE_CAMBIO = ['compases', 'segundos'] as const;

const esquemaModo = v.picklist(MODOS_DE_ENTRENAMIENTO, 'El modo de entrenamiento no existe.');

/** Un estímulo propio, que se suma al banco de su modo. */
export const esquemaDatosDeEstimulo = v.strictObject({
  modo: esquemaModo,
  texto: v.pipe(
    textoGuardable(LIMITES.textoDeEstimulo),
    v.check((texto) => texto.trim() !== '', 'Escribe el estímulo.'),
  ),
});

export type DatosDeEstimulo = v.InferOutput<typeof esquemaDatosDeEstimulo>;

interface TiemposDeSesion {
  readonly iniciadaEn: string;
  readonly finalizadaEn: string;
  readonly duracionSegundos: number;
}

function segundosTranscurridos({ iniciadaEn, finalizadaEn }: TiemposDeSesion): number {
  return (Date.parse(finalizadaEn) - Date.parse(iniciadaEn)) / 1000;
}

function duraLoQueDice(sesion: TiemposDeSesion): boolean {
  const desfase = Math.abs(sesion.duracionSegundos - segundosTranscurridos(sesion));
  return desfase <= LIMITES.desfaseDeDuracion;
}

const camposDeSesion = v.strictObject({
  modo: esquemaModo,
  /** Cada cuánto cambiaba el estímulo. */
  intervalo: v.strictObject({
    unidad: v.picklist(UNIDADES_DE_CAMBIO, 'La unidad debe ser «compases» o «segundos».'),
    cada: v.pipe(esquemaEntero, v.minValue(1), v.maxValue(LIMITES.intervaloDeSesion)),
  }),
  iniciadaEn: esquemaFechaRecibida,
  finalizadaEn: esquemaFechaRecibida,
  duracionSegundos: v.pipe(
    esquemaEntero,
    v.maxValue(LIMITES.duracionDeSesion, 'La sesión es demasiado larga.'),
  ),
  /** Los que se mostraron, en orden. */
  estimulos: v.pipe(
    v.array(textoGuardable(LIMITES.textoDeEstimulo)),
    v.maxLength(LIMITES.estimulosPorSesion, 'La sesión tiene demasiados estímulos.'),
    v.check(
      (estimulos) =>
        estimulos.reduce((suma, { length }) => suma + length, 0) <= LIMITES.caracteresPorSesion,
      'Los estímulos de la sesión ocupan demasiado.',
    ),
  ),
});

export const esquemaDatosDeSesion = v.pipe(
  camposDeSesion,
  v.forward(
    v.check(
      (sesion) => segundosTranscurridos(sesion) >= 0,
      'La sesión no puede terminar antes de empezar.',
    ),
    ['finalizadaEn'],
  ),
  v.forward(
    v.check(
      (sesion) => duraLoQueDice(sesion),
      'La duración no corresponde al inicio y al fin de la sesión.',
    ),
    ['duracionSegundos'],
  ),
);

export type DatosDeSesionDeEntrenamiento = v.InferOutput<typeof esquemaDatosDeSesion>;

/**
 * Si es una zona horaria de la IANA que este entorno conoce. `Intl` también acepta
 * desfases como `+05:00`: el patrón los descarta, porque no dicen cuándo cambia la hora.
 */
function esZonaHoraria(zona: string): boolean {
  if (!/^[A-Za-z][\w+-]*(?:\/[\w+-]+)*$/.test(zona)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

/** Parámetros de `GET /api/estadisticas`. */
export const esquemaConsultaDeEstadisticas = v.strictObject({
  /** Como la da `Intl.DateTimeFormat().resolvedOptions().timeZone`. */
  zona: v.pipe(
    v.string('Falta la zona horaria.'),
    v.maxLength(64, 'La zona horaria no existe.'),
    v.check(esZonaHoraria, 'La zona horaria no existe.'),
  ),
});

export const esquemaRespuestaDeEstadisticas = v.object({
  sesiones: v.number(),
  /** Minutos completos entre todas las sesiones. */
  minutos: v.number(),
  /** Días seguidos hasta hoy; si hoy no hubo sesión, hasta ayer. */
  rachaActual: v.number(),
  mejorRacha: v.number(),
});

export type RespuestaDeEstadisticas = v.InferOutput<typeof esquemaRespuestaDeEstadisticas>;
