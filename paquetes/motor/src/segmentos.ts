import type { PerfilFonetico, Vocal } from './tipos';

/**
 * Un sonido de la palabra con las letras que lo escriben. Las letras mudas
 * (`h`, la `u` de `que`/`gue`) quedan dentro del segmento vecino.
 */
export interface Segmento {
  esVocal: boolean;
  fonema: string;
  /** Índice de la primera letra que cubre. */
  desde: number;
  /** Índice final, exclusivo. */
  hasta: number;
  vocal: Vocal | null;
  conTilde: boolean;
  /** Vocal `i` o `u`, con o sin tilde. */
  cerrada: boolean;
  /** Vocal escrita con `y`. */
  esY: boolean;
}

interface DatosVocal {
  vocal: Vocal;
  conTilde: boolean;
}

const VOCALES = new Map<string, DatosVocal>([
  ['a', { vocal: 'a', conTilde: false }],
  ['á', { vocal: 'a', conTilde: true }],
  ['e', { vocal: 'e', conTilde: false }],
  ['é', { vocal: 'e', conTilde: true }],
  ['i', { vocal: 'i', conTilde: false }],
  ['í', { vocal: 'i', conTilde: true }],
  ['o', { vocal: 'o', conTilde: false }],
  ['ó', { vocal: 'o', conTilde: true }],
  ['u', { vocal: 'u', conTilde: false }],
  ['ú', { vocal: 'u', conTilde: true }],
  ['ü', { vocal: 'u', conTilde: false }],
]);

const E_O_I = new Set(['e', 'é', 'i', 'í']);
const LETRAS_ANTES_DE_R_FUERTE = new Set(['n', 'l', 's']);
const INICIOS_CON_CONSONANTE_MUDA = new Set(['ps', 'gn', 'mn', 'pt']);
const X_COMO_J = /^(?:m[eé]xic|oaxa|texa)/;
const LETRA_CON_SONIDO_PROPIO = /^[a-zñ]$/;

function crearVocal(datos: DatosVocal, esY: boolean): Omit<Segmento, 'desde' | 'hasta'> {
  return {
    esVocal: true,
    fonema: datos.vocal,
    vocal: datos.vocal,
    conTilde: datos.conTilde,
    cerrada: datos.vocal === 'i' || datos.vocal === 'u',
    esY,
  };
}

function crearConsonante(fonema: string): Omit<Segmento, 'desde' | 'hasta'> {
  return { esVocal: false, fonema, vocal: null, conTilde: false, cerrada: false, esY: false };
}

function esEoI(letra: string | undefined): boolean {
  return letra !== undefined && E_O_I.has(letra);
}

/** Devuelve el fonema de la consonante en `indice` y cuántas letras consume. */
function leerConsonante(
  letras: readonly string[],
  indice: number,
  palabra: string,
  perfil: PerfilFonetico,
): [fonema: string, largo: number] {
  const letra = letras[indice] ?? '';
  const siguiente: string | undefined = letras[indice + 1];
  const subsiguiente: string | undefined = letras[indice + 2];
  const sibilante = perfil.distincionZ ? 'z' : 's';

  switch (letra) {
    case 'c':
      if (siguiente === 'h') return ['ch', 2];
      return [esEoI(siguiente) ? sibilante : 'k', 1];
    case 'z':
      return [sibilante, 1];
    case 'q':
      return siguiente === 'u' && esEoI(subsiguiente) ? ['k', 2] : ['k', 1];
    case 'g':
      if (siguiente === 'u' && esEoI(subsiguiente)) return ['g', 2];
      return [esEoI(siguiente) ? 'j' : 'g', 1];
    case 'v':
      return ['b', 1];
    case 'l':
      return siguiente === 'l' ? ['y', 2] : ['l', 1];
    case 'r': {
      if (siguiente === 'r') return ['rr', 2];
      const anterior: string | undefined = letras[indice - 1];
      const esFuerte =
        indice === 0 || (anterior !== undefined && LETRAS_ANTES_DE_R_FUERTE.has(anterior));
      return [esFuerte ? 'rr' : 'r', 1];
    }
    case 'x':
      if (X_COMO_J.test(palabra)) return ['j', 1];
      return [indice === 0 ? 's' : 'ks', 1];
    case 'w':
      return ['u', 1];
    default:
      return [LETRA_CON_SONIDO_PROPIO.test(letra) ? letra : '', 1];
  }
}

/** Convierte las letras normalizadas de una palabra en sus sonidos. */
export function segmentar(letras: readonly string[], perfil: PerfilFonetico): Segmento[] {
  const segmentos: Segmento[] = [];
  const palabra = letras.join('');
  // Primera letra muda pendiente de unirse al segmento siguiente.
  let mudaDesde: number | null = null;
  let indice = 0;

  const agregar = (datos: Omit<Segmento, 'desde' | 'hasta'>, desde: number, hasta: number) => {
    segmentos.push({ ...datos, desde: mudaDesde ?? desde, hasta });
    mudaDesde = null;
  };

  if (INICIOS_CON_CONSONANTE_MUDA.has(palabra.slice(0, 2))) {
    mudaDesde = 0;
    indice = 1;
  }

  while (indice < letras.length) {
    const letra = letras[indice] ?? '';

    if (letra === 'h') {
      mudaDesde ??= indice;
      indice += 1;
      continue;
    }

    const datosVocal = VOCALES.get(letra);
    if (datosVocal !== undefined) {
      agregar(crearVocal(datosVocal, false), indice, indice + 1);
      indice += 1;
      continue;
    }

    if (letra === 'y' && indice === letras.length - 1) {
      agregar(crearVocal({ vocal: 'i', conTilde: false }, true), indice, indice + 1);
      indice += 1;
      continue;
    }

    const [fonema, largo] = leerConsonante(letras, indice, palabra, perfil);
    agregar(crearConsonante(fonema), indice, indice + largo);
    indice += largo;
  }

  // Una muda al final (la `h` de «bah») se une al último segmento.
  const ultimo = segmentos.at(-1);
  if (mudaDesde !== null && ultimo !== undefined) ultimo.hasta = letras.length;

  return segmentos;
}
