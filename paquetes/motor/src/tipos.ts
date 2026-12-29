export type Vocal = 'a' | 'e' | 'i' | 'o' | 'u';

/** Cómo se obtuvo la pronunciación de una sílaba. */
export type Lectura = 'espanol' | 'ingles' | 'sigla' | 'numero' | 'usuario';

export interface PerfilFonetico {
  /** Con `true`, `z`, `ce`, `ci` son un fonema distinto de `s`. */
  readonly distincionZ: boolean;
  /** Con `omitida`, la `s` final de sílaba no se pronuncia. */
  readonly sFinal: 'plena' | 'omitida';
  /** Con `true`, `-ado` final se pronuncia `-ao` y pierde una sílaba. */
  readonly adoComoAo: boolean;
}

export interface Silaba {
  /** Offset inicial en unidades UTF-16 sobre el texto recibido. */
  inicio: number;
  /** Offset final, exclusivo. */
  fin: number;
  fonemas: string;
  nucleo: Vocal;
  tonica: boolean;
  /** La sílaba se une por sinalefa con la primera de la palabra siguiente. */
  sinalefaConSiguiente: boolean;
  lectura: Lectura;
}

export interface PalabraAnalizada {
  inicio: number;
  fin: number;
  silabas: Silaba[];
}

export interface VersoMetrico {
  /** Palabras con al menos una sílaba, en orden. */
  palabras: PalabraAnalizada[];
  /** Todas las sílabas del verso, en orden. */
  silabas: Silaba[];
  silabasGramaticales: number;
  silabasMetricas: number;
}
