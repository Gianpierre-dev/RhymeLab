import * as v from 'valibot';
import {
  esquemaFecha,
  esquemaFechaRecibida,
  esquemaIdentificador,
  LIMITES,
  numeroEntre,
  textoGuardable,
} from './comun';

export const CLASES_DE_ARCHIVO = ['pista', 'toma'] as const;
export type ClaseDeArchivo = (typeof CLASES_DE_ARCHIVO)[number];

/**
 * Tipos que se pueden subir. El navegador informa variantes (`audio/x-wav`,
 * `video/ogg`): el cliente elige el tipo de esta lista según la extensión.
 */
export const TIPOS_DE_ARCHIVO = {
  pista: ['audio/mpeg', 'audio/wav', 'audio/ogg'],
  toma: ['audio/wav'],
} as const;
export type TipoDeArchivo = (typeof TIPOS_DE_ARCHIVO)[ClaseDeArchivo][number];

const archivoDeclarado = {
  /** Con el que se descargará. El servidor le quita rutas y caracteres no válidos. */
  nombre: v.pipe(
    v.string('Debe ser un texto.'),
    v.maxLength(
      LIMITES.nombreDeArchivo,
      `No puede superar los ${LIMITES.nombreDeArchivo} caracteres.`,
    ),
  ),
  /** Tamaño exacto: la subida se rechaza si el archivo mide otra cosa. */
  bytes: v.pipe(
    v.number('Debe ser un número.'),
    v.safeInteger('Debe ser un número entero.'),
    v.minValue(1, 'El archivo está vacío.'),
    v.maxValue(LIMITES.bytesPorArchivo, 'El archivo supera los 50 MB.'),
  ),
};

/** Cuerpo de `POST /api/biblioteca/subidas`. */
export const esquemaNuevaSubida = v.variant('clase', [
  v.strictObject({
    clase: v.literal('pista'),
    tipo: v.picklist(TIPOS_DE_ARCHIVO.pista, 'La pista debe ser MP3, WAV u OGG.'),
    ...archivoDeclarado,
  }),
  v.strictObject({
    clase: v.literal('toma'),
    tipo: v.picklist(TIPOS_DE_ARCHIVO.toma, 'La toma debe ser WAV.'),
    ...archivoDeclarado,
  }),
]);

export const esquemaRespuestaDeSubida = v.object({
  archivoId: esquemaIdentificador,
  /** Recibe el archivo con un `PUT` directo, sin cookies. */
  url: v.string(),
  /** Las que debe llevar ese `PUT`, tal cual. */
  cabeceras: v.record(v.string(), v.string()),
  /** Hasta cuándo se puede empezar la subida. */
  venceEn: esquemaFecha,
  /** Hasta cuándo se guarda el espacio; después hay que pedir otra subida. */
  confirmarAntesDe: esquemaFecha,
});

/** Respuesta de `POST /api/biblioteca/subidas/:id/confirmacion`. */
export const esquemaRespuestaDeConfirmacion = v.object({
  archivoId: esquemaIdentificador,
  /** Si para entonces ninguna pista o toma lo usa, se borra. `null` si ya está en uso. */
  usarAntesDe: v.nullable(esquemaFecha),
});

/** Respuesta de `GET /api/biblioteca/archivos/:id/descarga`. */
export const esquemaRespuestaDeDescarga = v.object({
  url: v.string(),
  venceEn: esquemaFecha,
  nombre: v.string(),
  tipo: v.string(),
  bytes: v.number(),
});

export type NuevaSubida = v.InferOutput<typeof esquemaNuevaSubida>;
export type RespuestaDeSubida = v.InferOutput<typeof esquemaRespuestaDeSubida>;
export type RespuestaDeConfirmacion = v.InferOutput<typeof esquemaRespuestaDeConfirmacion>;
export type RespuestaDeDescarga = v.InferOutput<typeof esquemaRespuestaDeDescarga>;

const DIA_EN_SEGUNDOS = 86_400;
const COMPASES_MAXIMOS = 1_000_000;
/** Las mismas que admite `ritmo`. */
const FIGURAS = [1, 2, 4, 8, 16, 32] as const;

const esquemaDuracion = v.pipe(
  numeroEntre(0, DIA_EN_SEGUNDOS),
  v.check((segundos) => segundos > 0, 'La duración debe ser mayor que 0.'),
);

const enteroEntre = (minimo: number, maximo: number) =>
  v.pipe(numeroEntre(minimo, maximo), v.safeInteger('Debe ser un número entero.'));

const rejilla = {
  bpm: v.pipe(
    numeroEntre(0, 1_000),
    v.check((bpm) => bpm > 0, 'El BPM debe ser mayor que 0.'),
  ),
  compas: v.strictObject({
    pulsos: enteroEntre(1, 64),
    figura: v.picklist(FIGURAS, 'La figura del compás no es válida.'),
  }),
  /** Segundos de la pista donde cae el primer golpe. */
  primerTiempo: numeroEntre(-DIA_EN_SEGUNDOS, DIA_EN_SEGUNDOS),
};

export const esquemaDatosDePista = v.strictObject({
  nombre: textoGuardable(LIMITES.nombreDeArchivo),
  /** Archivo ya confirmado, que no usa otro registro. */
  archivoId: esquemaIdentificador,
  duracionSegundos: esquemaDuracion,
  ...rejilla,
});

export const esquemaDatosDeToma = v.strictObject({
  letraId: esquemaIdentificador,
  /** Archivo ya confirmado, que no usa otro registro. */
  archivoId: esquemaIdentificador,
  duracionSegundos: esquemaDuracion,
  /** Segundos de la pista donde empezó el beat. */
  inicioDePista: numeroEntre(-DIA_EN_SEGUNDOS, DIA_EN_SEGUNDOS),
  /** Segundos que llega tarde la voz respecto al beat. */
  latencia: numeroEntre(-60, 60),
  /** Compases que esperó la letra. */
  desfase: enteroEntre(-COMPASES_MAXIMOS, COMPASES_MAXIMOS),
  /** Sobre qué se grabó. */
  beat: v.strictObject({
    /** `null` si fue el beat sintetizado. */
    pista: v.nullable(
      v.strictObject({
        nombre: textoGuardable(LIMITES.nombreDeArchivo),
        duracion: numeroEntre(0, DIA_EN_SEGUNDOS),
      }),
    ),
    ajustes: v.strictObject({
      ...rejilla,
      loopActivo: v.boolean('Debe ser verdadero o falso.'),
      loop: v.strictObject({
        compasInicial: enteroEntre(-COMPASES_MAXIMOS, COMPASES_MAXIMOS),
        compases: enteroEntre(1, COMPASES_MAXIMOS),
      }),
      velocidad: numeroEntre(0.25, 4),
      /** En semitonos. */
      tono: numeroEntre(-48, 48),
    }),
  }),
  grabadaEn: esquemaFechaRecibida,
});

export type DatosDePista = v.InferOutput<typeof esquemaDatosDePista>;
export type DatosDeToma = v.InferOutput<typeof esquemaDatosDeToma>;
