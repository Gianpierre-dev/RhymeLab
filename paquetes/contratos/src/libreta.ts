import * as v from 'valibot';
import { esquemaEntero, LIMITES, textoGuardable } from './comun';

export const VOCALES = ['a', 'e', 'i', 'o', 'u'] as const;

const esquemaSilaba = v.pipe(
  v.strictObject({
    fonemas: v.pipe(textoGuardable(20), v.nonEmpty('Falta el sonido de una sílaba.')),
    nucleo: v.picklist(VOCALES, 'El núcleo de una sílaba debe ser una vocal.'),
    tonica: v.boolean(),
    /** Cuántas letras de la palabra escrita cubre. */
    letras: v.pipe(esquemaEntero, v.maxValue(60)),
  }),
  v.check(
    ({ fonemas, nucleo }) => fonemas.includes(nucleo),
    'Una sílaba no contiene su vocal núcleo.',
  ),
);

/** Una entrada del diccionario del usuario, con la forma que recibe el motor. */
const esquemaPronunciacion = v.strictObject({
  palabra: v.pipe(textoGuardable(60), v.nonEmpty('Falta la palabra.')),
  silabas: v.pipe(
    v.array(esquemaSilaba),
    v.minLength(1, 'Una pronunciación necesita al menos una sílaba.'),
    v.maxLength(LIMITES.silabasPorPalabra, 'La pronunciación tiene demasiadas sílabas.'),
  ),
});

export const esquemaDatosDeLibreta = v.strictObject({
  nombre: textoGuardable(LIMITES.titulo),
  pronunciaciones: v.pipe(
    v.array(esquemaPronunciacion),
    v.maxLength(LIMITES.palabrasPorLibreta, 'La libreta tiene demasiadas pronunciaciones.'),
    v.check(
      (entradas) => new Set(entradas.map(({ palabra }) => palabra)).size === entradas.length,
      'Una palabra aparece dos veces en el diccionario.',
    ),
  ),
});

export type DatosDeLibreta = v.InferOutput<typeof esquemaDatosDeLibreta>;
