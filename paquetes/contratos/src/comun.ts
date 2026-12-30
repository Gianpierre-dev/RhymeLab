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
  textoDeEstimulo: 120,
  estimulosPorSesion: 5_000,
  /** Suma de todos los estímulos de una sesión. */
  caracteresPorSesion: 200_000,
  /** En segundos: siete días. */
  duracionDeSesion: 604_800,
  /** Segundos que puede diferir la duración de una sesión de lo que va de su inicio a su fin. */
  desfaseDeDuracion: 60,
  /** Compases o segundos entre estímulos. */
  intervaloDeSesion: 10_000,
  textoDeBusqueda: 200,
  resultadosPorPagina: 30,
  /** Hasta dónde se puede avanzar en los resultados de una búsqueda. */
  resultadosSalteados: 1_000,
  nombreDeArchivo: 255,
  /** 50 MB. */
  bytesPorArchivo: 50 * 1024 * 1024,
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
  estimulos: 2_000,
  estimulosConEliminados: 10_000,
  sesiones: 10_000,
  sesionesConEliminadas: 20_000,
  /** Enlaces que todavía abren una letra; superarlo es un error 409. */
  enlaces: 100,
  /** No rechaza nada: al crear un enlace se descartan los revocados o vencidos más antiguos. */
  enlacesInactivos: 500,
  pistas: 500,
  pistasConEliminadas: 5_000,
  tomas: 2_000,
  tomasConEliminadas: 20_000,
  /** 2 GB entre todos sus archivos y las subidas en curso; superarlo es un error 409. */
  bytesPorUsuario: 2 * 1024 * 1024 * 1024,
  /** Subidas pedidas y sin confirmar a la vez; superarlo es un error 409. */
  subidasEnCurso: 10,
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

export function numeroEntre(minimo: number, maximo: number) {
  return v.pipe(
    v.number('Debe ser un número.'),
    v.minValue(minimo, `No puede ser menor que ${minimo}.`),
    v.maxValue(maximo, `No puede ser mayor que ${maximo}.`),
  );
}

/** Un entero que llega como parámetro de la URL. */
export const enteroDeConsulta = v.pipe(
  v.string(),
  v.regex(/^\d{1,15}$/, 'Debe ser un número entero.'),
  v.transform(Number),
);

export const esquemaFecha = v.pipe(v.string(), v.isoTimestamp('La fecha no es válida.'));

const PRIMERA_FECHA = Date.UTC(2000, 0, 1);
const ULTIMA_FECHA = Date.UTC(2100, 0, 1);

function esFechaRazonable(fecha: string): boolean {
  const instante = Date.parse(fecha);
  return instante >= PRIMERA_FECHA && instante < ULTIMA_FECHA;
}

/** `Date` acepta el 30 de febrero y lo convierte en el 2 de marzo. */
function existeEnElCalendario(fecha: string): boolean {
  const [ano = 0, mes = 0, dia = 0] = fecha.slice(0, 10).split('-').map(Number);
  const reconstruida = new Date(Date.UTC(ano, mes - 1, dia));
  return reconstruida.getUTCMonth() === mes - 1 && reconstruida.getUTCDate() === dia;
}

/** Una fecha que envía el cliente. Sale en UTC, igual que como la devuelve el servidor. */
export const esquemaFechaRecibida = v.pipe(
  esquemaFecha,
  v.check(existeEnElCalendario, 'La fecha no existe.'),
  v.check(esFechaRazonable, 'La fecha está fuera de rango.'),
  v.transform((fecha) => new Date(fecha).toISOString()),
);
