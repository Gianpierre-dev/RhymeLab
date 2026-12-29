import type { DiccionarioPronunciacion } from './diccionarios';
import type { AcentoForzado, PerfilFonetico, Rango } from './tipos';
import { analizarVersoConOrigenes, type VersoConOrigenes } from './verso';

/** Opciones que afectan a la fonética de todos los versos por igual. */
export interface ContextoFonetico {
  readonly perfil: PerfilFonetico;
  readonly diccionarioIngles: DiccionarioPronunciacion | undefined;
  readonly diccionarioUsuario: DiccionarioPronunciacion | undefined;
}

/** Analiza la fonética de cada línea, con posiciones relativas a la línea. */
export type LectorDeLineas = (
  texto: string,
  lineas: readonly Rango[],
  contexto: ContextoFonetico,
  acentos: readonly AcentoForzado[],
) => VersoConOrigenes[];

function esMismoContexto(uno: ContextoFonetico, otro: ContextoFonetico): boolean {
  return (
    uno.perfil.distincionZ === otro.perfil.distincionZ &&
    uno.perfil.sFinal === otro.perfil.sFinal &&
    uno.perfil.adoComoAo === otro.perfil.adoComoAo &&
    uno.diccionarioIngles === otro.diccionarioIngles &&
    uno.diccionarioUsuario === otro.diccionarioUsuario
  );
}

function acentosDeLinea(linea: Rango, acentos: readonly AcentoForzado[]): AcentoForzado[] {
  return acentos
    .filter(({ inicio, fin }) => inicio >= linea.inicio && fin <= linea.fin)
    .map(({ inicio, fin, tonica }) => ({
      inicio: inicio - linea.inicio,
      fin: fin - linea.inicio,
      tonica,
    }));
}

/** Una línea no contiene `\n`, así que el salto separa sin ambigüedad. */
function claveDeLinea(contenido: string, acentos: readonly AcentoForzado[]): string {
  if (acentos.length === 0) return contenido;
  const partes = acentos.map(({ inicio, fin, tonica }) => `${inicio},${fin},${tonica}`);
  return `${contenido}\n${partes.join(';')}`;
}

/**
 * Crea un lector que recuerda los versos de la última letra leída. Un diccionario
 * se reconoce por identidad: para cambiar su contenido hay que pasar otro objeto.
 */
export function crearLectorDeLineas(): LectorDeLineas {
  let contextoPrevio: ContextoFonetico | undefined;
  let previos = new Map<string, VersoConOrigenes>();

  return (texto, lineas, contexto, acentos) => {
    if (contextoPrevio === undefined || !esMismoContexto(contextoPrevio, contexto)) {
      previos = new Map();
    }
    const vigentes = new Map<string, VersoConOrigenes>();

    const versos = lineas.map((linea) => {
      const contenido = texto.slice(linea.inicio, linea.fin);
      const acentosForzados = acentosDeLinea(linea, acentos);
      const clave = claveDeLinea(contenido, acentosForzados);
      const verso =
        vigentes.get(clave) ??
        previos.get(clave) ??
        analizarVersoConOrigenes(contenido, { ...contexto, acentosForzados });
      vigentes.set(clave, verso);
      return verso;
    });

    contextoPrevio = contexto;
    previos = vigentes;
    return versos;
  };
}
