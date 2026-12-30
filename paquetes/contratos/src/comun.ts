import * as v from 'valibot';

/** Postgres no guarda el carácter nulo, y un sustituto suelto no se puede codificar en UTF-8. */
const CARACTER_NO_GUARDABLE = /\0|\p{Surrogate}/u;

export const LIMITES = {
  cambiosPorEnvio: 50,
  registrosPorPagina: 100,
  titulo: 200,
  textoDeLetra: 100_000,
  rimasPorLetra: 500,
  rangosPorLetra: 2_000,
  acentosPorLetra: 2_000,
  palabrasPorLibreta: 2_000,
  silabasPorPalabra: 30,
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

export const esquemaFecha = v.pipe(v.string(), v.isoTimestamp('La fecha no es válida.'));
