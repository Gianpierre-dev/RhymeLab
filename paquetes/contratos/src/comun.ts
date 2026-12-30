import * as v from 'valibot';

/** Postgres no guarda el carácter nulo, y un sustituto suelto no se puede codificar en UTF-8. */
const CARACTER_NO_GUARDABLE = /\0|\p{Surrogate}/u;

/**
 * Lo que admite un solo registro o una petición; superarlo es un error 400. Un
 * registro con todo al máximo cabe con holgura en los 2 MB que acepta la API.
 */
export const LIMITES = {
  cambiosPorEnvio: 50,
  registrosPorPagina: 100,
  titulo: 200,
  textoDeLetra: 100_000,
  rimasPorLetra: 500,
  rangosPorLetra: 2_000,
  acentosPorLetra: 2_000,
  /** Mayor índice de la sílaba tónica en un acento forzado. */
  silabaTonica: 30,
  palabrasPorLibreta: 500,
  silabasPorPalabra: 12,
  /** Caben 12 sílabas con todos sus sonidos al máximo, más sus vocales. */
  claveDeRima: 300,
  silabasSugeridas: 20,
  sugerenciasPorConsulta: 100,
} as const;

/** Lo que puede guardar un usuario; superarlo rechaza el cambio con `cuota_excedida`. */
export const CUOTAS = {
  libretas: 200,
  letras: 5_000,
  /** Los eliminados siguen ocupando lugar: sin este tope, crear y eliminar no tendría fin. */
  libretasConEliminadas: 1_000,
  letrasConEliminadas: 20_000,
  caracteresPorLetra: 50_000,
  /** No rechaza nada: al guardar una versión nueva se descartan las más antiguas. */
  versionesPorLetra: 100,
} as const;

export function textoGuardable(maximo: number) {
  return v.pipe(
    v.string('Debe ser un texto.'),
    v.maxLength(maximo, `No puede superar los ${maximo} caracteres.`),
    v.check((texto) => !CARACTER_NO_GUARDABLE.test(texto), 'Contiene caracteres no válidos.'),
  );
}

export const esquemaIdentificador = v.pipe(
  v.string('Debe ser un identificador.'),
  v.uuid('El identificador no es válido.'),
  // Postgres devuelve los UUID en minúsculas: se comparan siempre en esa forma.
  v.toLowerCase(),
);

export const esquemaEntero = v.pipe(
  v.number('Debe ser un número.'),
  v.safeInteger('Debe ser un número entero.'),
  v.minValue(0, 'No puede ser negativo.'),
);

/** Un entero que llega como parámetro de la URL. */
export const enteroDeConsulta = v.pipe(
  v.string(),
  v.regex(/^\d{1,15}$/, 'Debe ser un número entero.'),
  v.transform(Number),
);

export const esquemaFecha = v.pipe(v.string(), v.isoTimestamp('La fecha no es válida.'));
