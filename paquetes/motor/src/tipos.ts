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

/** Cuánto pueden diferir dos tramos para que se acepten como rima. */
export type Tolerancia = 'estricta' | 'flexible';

/** Rango `[inicio, fin)` en unidades UTF-16 sobre el texto recibido. */
export interface Rango {
  readonly inicio: number;
  readonly fin: number;
}

/**
 * Acento elegido por el usuario para una palabra. Su rango es el de la palabra
 * completa; si no coincide con ninguna, o la sílaba no existe, se ignora.
 */
export interface AcentoForzado extends Rango {
  /** Índice de la sílaba tónica dentro de la palabra, o `null` si no tiene. */
  readonly tonica: number | null;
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

/** Sílabas consecutivas de un verso que riman con las de otro lugar de la letra. */
/**
 * Parte de un tramo de rima. Las partes de una misma rama coinciden entre sí sílaba a
 * sílaba, mientras que un grupo solo asegura que sus tramos terminan igual.
 */
export interface ParteDeTramo {
  /**
   * La rama principal de un grupo lleva el número del grupo; las que se separan de ella,
   * números que siguen al del último grupo, por orden de aparición.
   */
  idRama: number;
  inicio: number;
  fin: number;
}

export interface TramoRima {
  /** Compartido por los tramos que riman; desde 1, por orden de aparición. */
  idGrupo: number;
  /** Cubren el tramo de izquierda a derecha, sin huecos. */
  partes: ParteDeTramo[];
  tipo: 'consonante' | 'asonante';
  coincidencia: 'exacta' | 'aproximada';
  origen: 'detectada' | 'manual';
  cantidadSilabas: number;
  /** Llega al final del verso e incluye su última tónica. */
  esFinal: boolean;
  /** Vocal núcleo de cada sílaba: `e-e-a-i`. */
  esqueleto: string;
  inicio: number;
  fin: number;
}

/**
 * Una palabra, o dos seguidas, que repite casi las mismas consonantes que otro fragmento
 * cercano, en cualquier orden: «atravesar» / «tras haber».
 */
export interface EcoConsonantico {
  /** Compartido por los fragmentos que se hacen eco; desde 1, por orden de aparición. */
  idEco: number;
  /** Consonantes del fragmento, en orden: `t-r-b-s-r`. */
  consonantes: string;
  inicio: number;
  fin: number;
}

/**
 * Sílabas cuyo sonido reaparece igual en otro lugar cercano, sin mirar los espacios ni
 * el acento: «medio» / «me dio», «atravesar» / «besado», «hábitat» / «habitar».
 */
export interface CalcoSonoro {
  /** Compartido por los fragmentos que suenan igual; desde 1, por orden de aparición. */
  idCalco: number;
  /** Los sonidos que se repiten: `besa`. Las sílabas marcadas pueden tener alguno más. */
  sonido: string;
  inicio: number;
  fin: number;
}

/** Una línea de la letra, también si está vacía. */
export interface VersoAnalizado {
  /** Número de línea, desde 0. */
  indice: number;
  inicio: number;
  fin: number;
  silabasGramaticales: number;
  silabasMetricas: number;
  silabas: Silaba[];
  /** En orden y sin sílabas en común. */
  tramos: TramoRima[];
  /** En orden y sin palabras en común. Pueden coincidir con un tramo de rima. */
  ecos: EcoConsonantico[];
  /** En orden y sin sílabas en común. Pueden coincidir con un tramo de rima o con un eco. */
  calcos: CalcoSonoro[];
}

export interface AnalisisLetra {
  versos: VersoAnalizado[];
}
