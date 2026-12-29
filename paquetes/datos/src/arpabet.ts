/** Fonema de CMU: símbolo ARPAbet y acento (solo las vocales lo llevan). */
export interface FonemaArpabet {
  readonly simbolo: string;
  readonly esVocal: boolean;
  /** Acento primario o secundario. */
  readonly tonico: boolean;
}

/** Cómo pronuncia un hablante de español cada vocal del inglés. */
const VOCALES: Readonly<Record<string, string>> = {
  AA: 'a',
  AE: 'a',
  AH: 'a',
  AO: 'o',
  AW: 'au',
  AY: 'ai',
  EH: 'e',
  ER: 'er',
  EY: 'ei',
  IH: 'i',
  IY: 'i',
  OW: 'ou',
  OY: 'oi',
  UH: 'u',
  UW: 'u',
};

const CONSONANTES: Readonly<Record<string, string>> = {
  B: 'b',
  CH: 'ch',
  D: 'd',
  DH: 'd',
  F: 'f',
  G: 'g',
  HH: 'j',
  JH: 'y',
  K: 'k',
  L: 'l',
  M: 'm',
  N: 'n',
  NG: 'n',
  P: 'p',
  R: 'r',
  S: 's',
  SH: 'ch',
  T: 't',
  TH: 't',
  V: 'b',
  W: 'u',
  Y: 'y',
  Z: 's',
  ZH: 'y',
};

const FONEMA = /^([A-Z]+)([012])?$/;
const PRIMERA_VOCAL_ABIERTA = /[aeo]/;
const PRIMERA_VOCAL_CERRADA = /[iuy]/;
/** Cuando ninguna letra escribe la vocal neutra (rhythm, prism). */
const VOCAL_NEUTRA_SIN_LETRA = 'e';

export function leerFonema(crudo: string): FonemaArpabet {
  const [, simbolo = '', acento] = FONEMA.exec(crudo) ?? [];
  const esVocal = simbolo in VOCALES;
  if (!esVocal && !(simbolo in CONSONANTES)) throw new Error(`Fonema desconocido: «${crudo}»`);
  return { simbolo, esVocal, tonico: acento === '1' || acento === '2' };
}

/** La vocal neutra suena como la vocal con la que está escrita. */
function vocalEscrita(letras: string): string {
  const abierta = PRIMERA_VOCAL_ABIERTA.exec(letras)?.[0];
  if (abierta !== undefined) return abierta;
  const cerrada = PRIMERA_VOCAL_CERRADA.exec(letras)?.[0];
  if (cerrada === undefined) return VOCAL_NEUTRA_SIN_LETRA;
  return cerrada === 'y' ? 'i' : cerrada;
}

/** Adapta un fonema al alfabeto del motor. `letras` es cómo está escrito. */
export function adaptarFonema(fonema: FonemaArpabet, letras: string): string {
  if (fonema.simbolo === 'AH' && !fonema.tonico) return vocalEscrita(letras);
  return VOCALES[fonema.simbolo] ?? CONSONANTES[fonema.simbolo] ?? '';
}
