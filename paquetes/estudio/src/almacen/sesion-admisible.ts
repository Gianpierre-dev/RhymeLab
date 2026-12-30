import { LIMITES } from '@rhymelab/contratos';
import type { DatosDeSesion } from './tipos';

/** Los primeros que caben en los máximos del servidor. */
function recortarEstimulos(estimulos: readonly string[]): string[] {
  let caracteres = 0;
  const sobra = estimulos.findIndex((estimulo) => {
    caracteres += estimulo.length;
    return caracteres > LIMITES.caracteresPorSesion;
  });
  const caben = sobra === -1 ? estimulos.length : sobra;
  return estimulos.slice(0, Math.min(caben, LIMITES.estimulosPorSesion));
}

/**
 * La sesión tal como la admite el servidor. El reloj del equipo puede corregirse a mitad de una
 * sesión y dejar el fin antes del inicio: un solo registro así haría rechazar el envío entero.
 */
export function sanearSesion(sesion: DatosDeSesion): DatosDeSesion {
  const inicio = Date.parse(sesion.iniciadaEn);
  const ultimoFin = inicio + LIMITES.duracionDeSesion * 1000;
  const fin = Math.min(Math.max(inicio, Date.parse(sesion.finalizadaEn)), ultimoFin);
  const transcurridos = Math.round((fin - inicio) / 1000);
  const corresponde =
    Math.abs(sesion.duracionSegundos - transcurridos) < LIMITES.desfaseDeDuracion &&
    sesion.duracionSegundos <= LIMITES.duracionDeSesion;
  return {
    ...sesion,
    intervalo: {
      unidad: sesion.intervalo.unidad,
      cada: Math.min(sesion.intervalo.cada, LIMITES.intervaloDeSesion),
    },
    iniciadaEn: new Date(inicio).toISOString(),
    finalizadaEn: new Date(fin).toISOString(),
    duracionSegundos: corresponde ? sesion.duracionSegundos : transcurridos,
    estimulos: recortarEstimulos(sesion.estimulos),
  };
}
