import { indicesTonicos } from './acento';
import { descomponerEnUnidades, type Unidad } from './letras';
import { PERFILES } from './perfiles';
import { segmentar } from './segmentos';
import { silabear, type SilabaCruda } from './silabeo';
import type { PalabraAnalizada, PerfilFonetico, Silaba, VersoMetrico } from './tipos';

interface PalabraInterna {
  inicio: number;
  fin: number;
  /** Palabra normalizada, para consultar listas. */
  forma: string;
  unidades: Unidad[];
  silabas: SilabaCruda[];
  tonicas: number[];
}

const PALABRA = /[\p{L}\p{M}]+/gu;
const DIGITO = /\p{N}/u;

const ATONAS = new Set([
  // artículos
  ...['el', 'la', 'los', 'las', 'lo'],
  // posesivos antepuestos
  ...['mi', 'tu', 'su', 'mis', 'tus', 'sus'],
  // clíticos
  ...['me', 'te', 'se', 'le', 'les', 'nos'],
  // preposiciones
  ...['a', 'de', 'en', 'con', 'por', 'sin', 'para', 'tras', 'desde', 'sobre', 'entre', 'hasta'],
  // conjunciones
  ...['y', 'e', 'o', 'u', 'ni', 'que', 'si', 'pero', 'mas', 'aunque', 'porque', 'pues'],
  // relativos sin tilde
  ...['quien', 'donde', 'cuando', 'como', 'cual'],
  // contracciones
  ...['al', 'del'],
]);

/** Átonas que también son formas verbales. */
const ATONAS_QUE_PUEDEN_SER_VERBO = new Set(['como', 'para', 'entre', 'sobre']);

/** Palabras tras las que viene un verbo: clíticos, `no` y pronombres sujeto. */
const ANTECEDEN_A_VERBO = new Set([
  ...['me', 'te', 'se', 'lo', 'la', 'le', 'los', 'las', 'les', 'nos', 'no'],
  ...['yo', 'tú', 'vos', 'él', 'ella', 'usted', 'nosotros', 'nosotras'],
  ...['ustedes', 'ellos', 'ellas'],
]);

/** Palabras tras las que «sobre» es sustantivo. */
const ANTECEDEN_A_SUSTANTIVO = new Set([
  ...['el', 'un', 'este', 'ese', 'aquel', 'mi', 'tu', 'su', 'del', 'al'],
  ...['cada', 'otro', 'algún', 'ningún'],
]);

function esTonicaPorContexto(forma: string, anterior: string | undefined): boolean {
  if (anterior === undefined) return false;
  if (forma === 'sobre' && ANTECEDEN_A_SUSTANTIVO.has(anterior)) return true;
  return ATONAS_QUE_PUEDEN_SER_VERBO.has(forma) && ANTECEDEN_A_VERBO.has(anterior);
}

/** Con `-ado` como `-ao`, las dos últimas sílabas se pronuncian en una. */
function fusionarAdo(silabas: SilabaCruda[], tonicas: readonly number[]): void {
  const indicePenultima = silabas.length - 2;
  const penultima = silabas[indicePenultima];
  const ultima = silabas[indicePenultima + 1];
  if (penultima === undefined || ultima === undefined) return;
  if (ultima.fonemas !== 'do' && ultima.fonemas !== 'dos') return;
  if (!penultima.fonemas.endsWith('a') || !tonicas.includes(indicePenultima)) return;

  silabas.splice(indicePenultima, 2, {
    ...penultima,
    hasta: ultima.hasta,
    fonemas: penultima.fonemas + ultima.fonemas.slice(1),
    terminaEnVocal: ultima.terminaEnVocal,
    finalConYDeslizada: false,
  });
}

function omitirSFinal(silabas: SilabaCruda[]): void {
  for (const silaba of silabas) {
    const terminaEnS = !silaba.terminaEnVocal && silaba.fonemas.endsWith('s');
    if (terminaEnS && silaba.fonemas.length > 1) silaba.fonemas = silaba.fonemas.slice(0, -1);
  }
}

function analizarPalabra(
  texto: string,
  inicio: number,
  fin: number,
  perfil: PerfilFonetico,
): PalabraInterna {
  const unidades = descomponerEnUnidades(texto, inicio, fin);
  const letras = unidades.map((unidad) => unidad.letra);
  const silabas = silabear(segmentar(letras, perfil));
  const tonicas = indicesTonicos(letras, silabas);

  if (perfil.adoComoAo) fusionarAdo(silabas, tonicas);
  if (perfil.sFinal === 'omitida') omitirSFinal(silabas);

  return { inicio, fin, forma: letras.join(''), unidades, silabas, tonicas };
}

/** Deja sin tónica a las palabras átonas, salvo la última del verso. */
function aplicarAtonas(palabras: readonly PalabraInterna[]): void {
  const ultimaConSilabas = palabras.findLast((palabra) => palabra.silabas.length > 0);

  palabras.forEach((palabra, indice) => {
    if (palabra === ultimaConSilabas || !ATONAS.has(palabra.forma)) return;
    if (esTonicaPorContexto(palabra.forma, palabras[indice - 1]?.forma)) return;
    palabra.tonicas = [];
  });
}

function hayUnion(texto: string, primera: PalabraInterna, segunda: PalabraInterna): boolean {
  const final = primera.silabas.at(-1);
  const inicial = segunda.silabas[0];
  if (final === undefined || inicial === undefined) return false;
  if (DIGITO.test(texto.slice(primera.fin, segunda.inicio))) return false;
  if (!final.terminaEnVocal || final.finalConYDeslizada) return false;
  return inicial.empiezaEnVocal && !inicial.inicioDeslizado;
}

/** Índices de las palabras que se unen por sinalefa con la siguiente. */
function detectarSinalefas(texto: string, palabras: readonly PalabraInterna[]): Set<number> {
  const uniones = new Set<number>();

  palabras.forEach((palabra, indice) => {
    const siguiente = palabras[indice + 1];
    if (siguiente !== undefined && hayUnion(texto, palabra, siguiente)) uniones.add(indice);
  });

  // La conjunción «y» entre dos vocales se apoya solo en la que le sigue.
  palabras.forEach((palabra, indice) => {
    if (palabra.forma === 'y' && uniones.has(indice - 1) && uniones.has(indice)) {
      uniones.delete(indice - 1);
    }
  });

  return uniones;
}

function construirSilabas(palabra: PalabraInterna, seUneConSiguiente: boolean): Silaba[] {
  return palabra.silabas.flatMap((cruda, indice): Silaba[] => {
    const primera = palabra.unidades[cruda.desde];
    const ultima = palabra.unidades[cruda.hasta - 1];
    if (primera === undefined || ultima === undefined) return [];

    return [
      {
        inicio: primera.inicio,
        fin: ultima.fin,
        fonemas: cruda.fonemas,
        nucleo: cruda.nucleo,
        tonica: palabra.tonicas.includes(indice),
        sinalefaConSiguiente: seUneConSiguiente && indice === palabra.silabas.length - 1,
        lectura: 'espanol',
      },
    ];
  });
}

/**
 * Analiza un verso: sílabas con su posición en el texto, fonemas, acento y
 * conteo gramatical y métrico. No modifica ni normaliza el texto recibido.
 */
export function analizarVerso(
  texto: string,
  perfil: PerfilFonetico = PERFILES.latino,
): VersoMetrico {
  const internas = Array.from(texto.matchAll(PALABRA), (coincidencia) =>
    analizarPalabra(
      texto,
      coincidencia.index,
      coincidencia.index + coincidencia[0].length,
      perfil,
    ),
  );

  aplicarAtonas(internas);
  const uniones = detectarSinalefas(texto, internas);

  const palabras: PalabraAnalizada[] = internas
    .map((interna, indice) => ({
      inicio: interna.inicio,
      fin: interna.fin,
      silabas: construirSilabas(interna, uniones.has(indice)),
    }))
    .filter((palabra) => palabra.silabas.length > 0);

  const silabas = palabras.flatMap((palabra) => palabra.silabas);

  return {
    palabras,
    silabas,
    silabasGramaticales: silabas.length,
    silabasMetricas: silabas.length - uniones.size,
  };
}
