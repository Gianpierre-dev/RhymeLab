import {
  LIMITES,
  type DatosDePista as PistaEnLaNube,
  type DatosDeToma as TomaEnLaNube,
} from '@rhymelab/contratos';
import type {
  DatosDePista,
  DatosDeToma,
  DatosEnLaNube,
  DatosPorRecurso,
  RecursoSincronizado,
} from './tipos';

/*
 * Aquí una pista y una toma guardan su archivo; en la nube solo lo nombran. Los demás recursos
 * tienen la misma forma en los dos lados.
 */

type Conversiones = {
  readonly [R in RecursoSincronizado]: {
    readonly sube: (datos: DatosPorRecurso[R]) => DatosEnLaNube[R] | null;
    readonly baja: (
      datos: DatosEnLaNube[R],
      previos: DatosPorRecurso[R] | undefined,
    ) => DatosPorRecurso[R];
  };
};

/** Los mismos que el servidor no puede guardar. */
const NO_GUARDABLES = /[\0\p{Surrogate}]/gu;

export const nombreGuardable = (nombre: string): string =>
  nombre.slice(0, LIMITES.nombreDeArchivo).replace(NO_GUARDABLES, '');

function subirPista(datos: DatosDePista): PistaEnLaNube | null {
  const { nombre, archivoId, duracionSegundos, bpm, compas, primerTiempo } = datos;
  if (archivoId === undefined || duracionSegundos === undefined) return null;
  return { nombre: nombreGuardable(nombre), archivoId, duracionSegundos, bpm, compas, primerTiempo };
}

function subirToma(datos: DatosDeToma): TomaEnLaNube | null {
  const { letraId, archivoId, duracionSegundos, inicioDePista, latencia, desfase, beat } = datos;
  if (archivoId === undefined) return null;
  const pista = beat.pista && { ...beat.pista, nombre: nombreGuardable(beat.pista.nombre) };
  return {
    letraId,
    archivoId,
    duracionSegundos,
    inicioDePista,
    latencia,
    desfase,
    beat: { ...beat, pista },
    grabadaEn: datos.grabadaEn,
  };
}

const igual = { sube: <T>(datos: T) => datos, baja: <T>(datos: T) => datos };

const CONVERSIONES: Conversiones = {
  libretas: igual,
  letras: igual,
  ajustes: igual,
  estimulos: igual,
  sesiones: igual,
  pistas: {
    sube: subirPista,
    baja: (datos, previos) => ({
      ...datos,
      archivo: previos?.archivoId === datos.archivoId ? previos.archivo : null,
    }),
  },
  tomas: {
    sube: subirToma,
    baja: (datos, previos) => ({
      ...datos,
      audio: previos?.archivoId === datos.archivoId ? previos.audio : null,
    }),
  },
};

/** `null` si todavía no se puede enviar: su archivo no está en la nube. */
export function aLaNube<R extends RecursoSincronizado>(
  recurso: R,
  datos: DatosPorRecurso[R],
): DatosEnLaNube[R] | null {
  return CONVERSIONES[recurso].sube(datos);
}

/** Con el archivo que ya había aquí, si es el mismo; si no, queda por descargar. */
export function desdeLaNube<R extends RecursoSincronizado>(
  recurso: R,
  datos: DatosEnLaNube[R],
  previos: DatosPorRecurso[R] | undefined,
): DatosPorRecurso[R] {
  return CONVERSIONES[recurso].baja(datos, previos);
}

/** El servidor ya no tiene su archivo: hay que respaldarlo otra vez. */
export const sinArchivoEnLaNube = <T extends DatosDePista | DatosDeToma>(datos: T): T => ({
  ...datos,
  archivoId: undefined,
});
