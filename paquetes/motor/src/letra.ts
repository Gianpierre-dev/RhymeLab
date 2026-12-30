import { crearLectorDeLineas } from './cache-de-versos';
import { detectarCalcos } from './calcos';
import type { DiccionarioPronunciacion } from './diccionarios';
import { detectarEcos } from './ecos';
import { dividirEnLineas } from './lineas';
import { PERFILES } from './perfiles';
import { detectarTramos } from './rimas';
import type {
  AcentoForzado,
  AnalisisLetra,
  PerfilFonetico,
  Rango,
  Silaba,
  Tolerancia,
} from './tipos';
import type { VersoConOrigenes } from './verso';

const ALCANCE_POR_DEFECTO = 4;

export interface OpcionesAnalisis {
  /** Por defecto, `PERFILES.latino`. */
  readonly perfil?: PerfilFonetico | undefined;
  /** Por defecto, `estricta`. */
  readonly tolerancia?: Tolerancia | undefined;
  /** Distancia máxima entre versos que riman, sin contar los vacíos. Por defecto, 4. */
  readonly alcanceVersos?: number | 'todo' | undefined;
  readonly diccionarioIngles?: DiccionarioPronunciacion | undefined;
  readonly diccionarioUsuario?: DiccionarioPronunciacion | undefined;
  /** Conjuntos de rangos que el usuario marcó como rima entre sí. */
  readonly rimasManuales?: readonly (readonly Rango[])[] | undefined;
  readonly acentosForzados?: readonly AcentoForzado[] | undefined;
}

export type AnalizadorDeLetras = (texto: string, opciones?: OpcionesAnalisis) => AnalisisLetra;

/** Copia las sílabas de un verso leído, con su posición en el texto completo. */
function ubicarEnTexto({ metrico, origenes }: VersoConOrigenes, desplazamiento: number) {
  const silabas = metrico.silabas.map(
    (silaba): Silaba => ({
      ...silaba,
      inicio: silaba.inicio + desplazamiento,
      fin: silaba.fin + desplazamiento,
    }),
  );
  return {
    silabas,
    origenes,
    silabasMetricas: metrico.silabasMetricas,
    palabras: metrico.palabras,
    desplazamiento,
  };
}

/**
 * Crea un analizador de letras que recuerda la fonética de los versos de su último
 * análisis: al editar una letra, solo se vuelven a leer los versos que cambian.
 */
export function crearAnalizador(): AnalizadorDeLetras {
  const leerLineas = crearLectorDeLineas();

  return (texto, opciones = {}) => {
    const { perfil = PERFILES.latino, diccionarioIngles, diccionarioUsuario } = opciones;
    const lineas = dividirEnLineas(texto);
    const contexto = { perfil, diccionarioIngles, diccionarioUsuario };
    const versos = leerLineas(texto, lineas, contexto, opciones.acentosForzados ?? []).map(
      (verso, indice) => ubicarEnTexto(verso, lineas[indice]?.inicio ?? 0),
    );
    const tramos = detectarTramos(versos, {
      tolerancia: opciones.tolerancia ?? 'estricta',
      alcanceVersos: opciones.alcanceVersos ?? ALCANCE_POR_DEFECTO,
      rimasManuales: opciones.rimasManuales ?? [],
    });
    const ecos = detectarEcos(versos);
    const calcos = detectarCalcos(versos);

    return {
      versos: versos.map(({ silabas, silabasMetricas }, indice) => ({
        indice,
        inicio: lineas[indice]?.inicio ?? 0,
        fin: lineas[indice]?.fin ?? 0,
        silabasGramaticales: silabas.length,
        silabasMetricas,
        silabas,
        tramos: tramos[indice] ?? [],
        ecos: ecos[indice] ?? [],
        calcos: calcos[indice] ?? [],
      })),
    };
  };
}

/** Analiza una letra completa, sin conservar nada entre llamadas. */
export function analizarLetra(texto: string, opciones: OpcionesAnalisis = {}): AnalisisLetra {
  return crearAnalizador()(texto, opciones);
}
