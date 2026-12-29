import { esParticulaDelEspanol, type ReglaDeAtonas } from './atonas';
import type {
  DiccionarioPronunciacion,
  EntradaPronunciacion,
  SilabaPronunciada,
} from './diccionarios';
import type { Ficha } from './fichas';
import { palabrasEnEspanol, palabrasEnIngles } from './numeros';
import {
  pronunciarConSilabas,
  pronunciarEnEspanol,
  pronunciarEnIngles,
  type Pronunciacion,
} from './palabra';
import {
  estaEnMayusculas,
  pronunciarSigla,
  silabasDeSiglaInglesa,
  tieneFormaDeSigla,
} from './siglas';
import type { Lectura, PerfilFonetico } from './tipos';

/** Una palabra pronunciada. Un número se lee con varias. */
export interface PalabraLeida extends Pronunciacion {
  forma: string;
  reglaDeAtonas: ReglaDeAtonas;
}

export interface FichaLeida {
  ficha: Ficha;
  lectura: Lectura;
  palabras: PalabraLeida[];
}

export interface OpcionesDeLectura {
  readonly perfil: PerfilFonetico;
  readonly diccionarioIngles?: DiccionarioPronunciacion | undefined;
  readonly diccionarioUsuario?: DiccionarioPronunciacion | undefined;
}

/** Lo que se sabe de una ficha antes de mirar sus vecinas. */
interface Candidata {
  readonly ficha: Ficha;
  readonly usuario: EntradaPronunciacion | undefined;
  readonly siglaInglesa: readonly SilabaPronunciada[] | undefined;
  readonly ingles: EntradaPronunciacion | undefined;
}

function letrasDe(forma: string): string[] {
  return Array.from(forma);
}

function esSoloInglesa({ usuario, siglaInglesa, ingles }: Candidata): boolean {
  return (
    usuario === undefined && siglaInglesa === undefined && ingles?.clase === 'soloInglesa'
  );
}

function tieneSoloVecinasInglesas(candidatas: readonly Candidata[], indice: number): boolean {
  const vecinas = [candidatas[indice - 1], candidatas[indice + 1]].filter(
    (vecina) => vecina !== undefined,
  );
  return vecinas.length > 0 && vecinas.every(esSoloInglesa);
}

/** Un verso escrito entero en mayúsculas no distingue «LA» sigla de «LA» artículo. */
function estaEscritoEnMayusculas(fichas: readonly Ficha[]): boolean {
  const comunes = fichas.filter(
    ({ tipo, texto }) => tipo === 'palabra' && silabasDeSiglaInglesa(texto) === undefined,
  );
  return comunes.length > 0 && comunes.every(({ texto }) => estaEnMayusculas(texto));
}

function crearCandidatas(
  fichas: readonly Ficha[],
  { diccionarioIngles, diccionarioUsuario }: OpcionesDeLectura,
): Candidata[] {
  const enMayusculas = estaEscritoEnMayusculas(fichas);

  return fichas.map((ficha) => {
    const esArticulo = enMayusculas && esParticulaDelEspanol(ficha.forma);
    return {
      ficha,
      usuario: diccionarioUsuario?.buscar(ficha.forma),
      siglaInglesa: esArticulo ? undefined : silabasDeSiglaInglesa(ficha.texto),
      ingles: diccionarioIngles?.buscar(ficha.forma),
    };
  });
}

function leerEnEspanol(forma: string, perfil: PerfilFonetico): PalabraLeida {
  return { ...pronunciarEnEspanol(letrasDe(forma), perfil), forma, reglaDeAtonas: 'espanol' };
}

/** Palabras de un número en inglés, o `null` si el diccionario no las tiene todas. */
function leerNumeroEnIngles(
  digitos: string,
  { perfil, diccionarioIngles }: OpcionesDeLectura,
): PalabraLeida[] | null {
  const leidas: PalabraLeida[] = [];
  for (const forma of palabrasEnIngles(digitos)) {
    const entrada = diccionarioIngles?.buscar(forma);
    if (entrada === undefined) return null;
    leidas.push({
      ...pronunciarEnIngles(entrada.silabas, perfil),
      forma,
      reglaDeAtonas: 'ninguna',
    });
  }
  return leidas;
}

function leerNumero(
  digitos: string,
  esIngles: boolean,
  opciones: OpcionesDeLectura,
): PalabraLeida[] {
  const enIngles = esIngles ? leerNumeroEnIngles(digitos, opciones) : null;
  return (
    enIngles ?? palabrasEnEspanol(digitos).map((forma) => leerEnEspanol(forma, opciones.perfil))
  );
}

function leerCandidata(
  candidatas: readonly Candidata[],
  indice: number,
  candidata: Candidata,
  opciones: OpcionesDeLectura,
): FichaLeida {
  const { ficha, usuario, siglaInglesa, ingles } = candidata;
  const { perfil } = opciones;
  const { forma } = ficha;

  if (usuario !== undefined) {
    const palabra = { ...pronunciarConSilabas(usuario.silabas), forma };
    return { ficha, lectura: 'usuario', palabras: [{ ...palabra, reglaDeAtonas: 'ninguna' }] };
  }

  if (siglaInglesa !== undefined) {
    const palabra = { ...pronunciarConSilabas(siglaInglesa), forma };
    return { ficha, lectura: 'sigla', palabras: [{ ...palabra, reglaDeAtonas: 'ninguna' }] };
  }

  if (ingles !== undefined) {
    const seLeeEnIngles =
      ingles.clase === 'soloInglesa' ||
      (!esParticulaDelEspanol(forma) && tieneSoloVecinasInglesas(candidatas, indice));
    if (!seLeeEnIngles) {
      return { ficha, lectura: 'espanol', palabras: [leerEnEspanol(forma, perfil)] };
    }
    const palabra = { ...pronunciarEnIngles(ingles.silabas, perfil), forma };
    return { ficha, lectura: 'ingles', palabras: [{ ...palabra, reglaDeAtonas: 'ingles' }] };
  }

  if (tieneFormaDeSigla(ficha.texto, letrasDe(forma))) {
    const palabra = { ...pronunciarSigla(letrasDe(forma), perfil), forma };
    return { ficha, lectura: 'sigla', palabras: [{ ...palabra, reglaDeAtonas: 'espanol' }] };
  }

  if (ficha.tipo === 'numero') {
    const esIngles = tieneSoloVecinasInglesas(candidatas, indice);
    return { ficha, lectura: 'numero', palabras: leerNumero(ficha.texto, esIngles, opciones) };
  }

  return { ficha, lectura: 'espanol', palabras: [leerEnEspanol(forma, perfil)] };
}

/**
 * Decide cómo se lee cada ficha del verso. En orden: diccionario del usuario,
 * siglas fijas en inglés, palabra solo inglesa, palabra ambigua, sigla, número y
 * reglas del español.
 *
 * Las siglas fijas van antes que el diccionario porque este contiene varias con
 * otra lectura (mc, og, la).
 */
export function leerFichas(fichas: readonly Ficha[], opciones: OpcionesDeLectura): FichaLeida[] {
  const candidatas = crearCandidatas(fichas, opciones);
  return candidatas.map((candidata, indice) =>
    leerCandidata(candidatas, indice, candidata, opciones),
  );
}
