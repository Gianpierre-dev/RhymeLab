import { esAtona } from './atonas';
import type { DiccionarioPronunciacion } from './diccionarios';
import { dividirEnFichas, type Ficha } from './fichas';
import { leerFichas, type FichaLeida, type PalabraLeida } from './lectura';
import { descomponerEnUnidades } from './letras';
import { PERFILES } from './perfiles';
import type {
  AcentoForzado,
  Lectura,
  PalabraAnalizada,
  PerfilFonetico,
  Silaba,
  VersoMetrico,
} from './tipos';

export interface OpcionesVerso {
  /** Por defecto, `PERFILES.latino`. */
  readonly perfil?: PerfilFonetico;
  /** Sin él, todo se lee en español, salvo las siglas fijas en inglés (MC, DJ). */
  readonly diccionarioIngles?: DiccionarioPronunciacion | undefined;
  /** Lecturas elegidas por el usuario; ganan sobre todo lo demás. */
  readonly diccionarioUsuario?: DiccionarioPronunciacion | undefined;
  /** Acentos elegidos por el usuario; ganan sobre cualquier regla. */
  readonly acentosForzados?: readonly AcentoForzado[] | undefined;
}

/** A qué palabra pertenece una sílaba y qué lugar ocupa en ella. */
export interface OrigenDeSilaba {
  readonly forma: string;
  readonly posicion: number;
  /** Cuántas sílabas de la palabra vienen después. */
  readonly restantes: number;
}

/** Un verso analizado, con el origen de cada una de sus sílabas. */
export interface VersoConOrigenes {
  readonly metrico: VersoMetrico;
  /** En el mismo orden que `metrico.silabas`. */
  readonly origenes: readonly OrigenDeSilaba[];
}

interface PalabraDelVerso extends PalabraLeida {
  ficha: Ficha;
  lectura: Lectura;
}

const DIGITO = /\p{N}/u;

function palabrasDe({ ficha, lectura, palabras }: FichaLeida): PalabraDelVerso[] {
  return palabras.map((palabra) => ({ ...palabra, ficha, lectura }));
}

/** Deja sin tónica a las palabras átonas, salvo la última del verso. */
function aplicarAtonas(palabras: readonly PalabraDelVerso[]): void {
  const ultimaConSilabas = palabras.findLast((palabra) => palabra.silabas.length > 0);

  palabras.forEach((palabra, indice) => {
    if (palabra === ultimaConSilabas) return;
    const anterior = palabras[indice - 1]?.forma;
    if (esAtona(palabra.forma, palabra.reglaDeAtonas, anterior, palabras[indice + 1]?.forma)) {
      palabra.tonicas = [];
    }
  });
}

/**
 * Aplica un acento forzado a las palabras con las que se lee una ficha. Las de un
 * número cuentan sus sílabas seguidas, como si fueran una sola palabra.
 */
function forzarAcento(palabras: readonly PalabraDelVerso[], tonica: number | null): void {
  const total = palabras.reduce((suma, { silabas }) => suma + silabas.length, 0);
  if (tonica !== null && (tonica < 0 || tonica >= total)) return;

  let previas = 0;
  for (const palabra of palabras) {
    const propia = tonica === null ? -1 : tonica - previas;
    palabra.tonicas = propia >= 0 && propia < palabra.silabas.length ? [propia] : [];
    previas += palabra.silabas.length;
  }
}

function hayUnion(texto: string, primera: PalabraDelVerso, segunda: PalabraDelVerso): boolean {
  const final = primera.silabas.at(-1);
  const inicial = segunda.silabas[0];
  if (final === undefined || inicial === undefined) return false;
  if (DIGITO.test(texto.slice(primera.ficha.fin, segunda.ficha.inicio))) return false;
  if (!final.terminaEnVocal || final.finalConYDeslizada) return false;
  return inicial.empiezaEnVocal && !inicial.inicioDeslizado;
}

/** Palabras que se unen por sinalefa con la siguiente. */
function detectarSinalefas(
  texto: string,
  palabras: readonly PalabraDelVerso[],
): Set<PalabraDelVerso> {
  const uniones = new Set<PalabraDelVerso>();

  palabras.forEach((palabra, indice) => {
    const siguiente = palabras[indice + 1];
    if (siguiente !== undefined && hayUnion(texto, palabra, siguiente)) uniones.add(palabra);
  });

  // La conjunción «y» entre dos vocales se apoya solo en la que le sigue.
  palabras.forEach((palabra, indice) => {
    const anterior = palabras[indice - 1];
    if (palabra.forma !== 'y' || anterior === undefined) return;
    if (uniones.has(anterior) && uniones.has(palabra)) uniones.delete(anterior);
  });

  return uniones;
}

/** Calcula el rango en el texto de `[desde, hasta)`, dado en letras de la ficha. */
function crearUbicador(
  texto: string,
  ficha: Ficha,
): (desde: number, hasta: number) => Pick<Silaba, 'inicio' | 'fin'> {
  // Las sílabas de un número comparten el rango del número completo.
  if (ficha.tipo === 'numero') return () => ({ inicio: ficha.inicio, fin: ficha.fin });

  const unidades = descomponerEnUnidades(texto, ficha.inicio, ficha.fin);
  const limite = (letra: number) => unidades[letra]?.inicio ?? ficha.fin;
  return (desde, hasta) => ({ inicio: limite(desde), fin: limite(hasta) });
}

function construirPalabra(
  texto: string,
  ficha: Ficha,
  palabras: readonly PalabraDelVerso[],
  uniones: ReadonlySet<PalabraDelVerso>,
): PalabraAnalizada {
  const ubicar = crearUbicador(texto, ficha);

  const silabas = palabras.flatMap((palabra) =>
    palabra.silabas.map((cruda, indice): Silaba => {
      const esUltima = indice === palabra.silabas.length - 1;
      return {
        ...ubicar(cruda.desde, cruda.hasta),
        fonemas: cruda.fonemas,
        nucleo: cruda.nucleo,
        tonica: palabra.tonicas.includes(indice),
        sinalefaConSiguiente: esUltima && uniones.has(palabra),
        lectura: palabra.lectura,
      };
    }),
  );

  return { inicio: ficha.inicio, fin: ficha.fin, silabas };
}

/** Análisis completo de un verso, con el origen de cada sílaba. */
export function analizarVersoConOrigenes(
  texto: string,
  opciones: OpcionesVerso = {},
): VersoConOrigenes {
  const {
    perfil = PERFILES.latino,
    diccionarioIngles,
    diccionarioUsuario,
    acentosForzados = [],
  } = opciones;
  const fichas = dividirEnFichas(texto, diccionarioIngles);
  const grupos = leerFichas(fichas, { perfil, diccionarioIngles, diccionarioUsuario }).map(
    (leida) => ({ ficha: leida.ficha, propias: palabrasDe(leida) }),
  );
  const todas = grupos.flatMap(({ propias }) => propias);

  aplicarAtonas(todas);
  for (const { inicio, fin, tonica } of acentosForzados) {
    const grupo = grupos.find(({ ficha }) => ficha.inicio === inicio && ficha.fin === fin);
    if (grupo !== undefined) forzarAcento(grupo.propias, tonica);
  }
  const uniones = detectarSinalefas(texto, todas);

  const palabras = grupos
    .map(({ ficha, propias }) => construirPalabra(texto, ficha, propias, uniones))
    .filter((palabra) => palabra.silabas.length > 0);
  const silabas = palabras.flatMap((palabra) => palabra.silabas);

  return {
    metrico: {
      palabras,
      silabas,
      silabasGramaticales: silabas.length,
      silabasMetricas: silabas.length - uniones.size,
    },
    origenes: todas.flatMap(({ forma, silabas: propias }) =>
      propias.map((_, posicion) => ({
        forma,
        posicion,
        restantes: propias.length - 1 - posicion,
      })),
    ),
  };
}

/**
 * Analiza un verso: sílabas con su posición en el texto, fonemas, acento y
 * conteo gramatical y métrico. No modifica ni normaliza el texto recibido.
 */
export function analizarVerso(texto: string, opciones: OpcionesVerso = {}): VersoMetrico {
  return analizarVersoConOrigenes(texto, opciones).metrico;
}
