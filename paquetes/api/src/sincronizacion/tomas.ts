import { CUOTAS, type DatosDeToma } from '@rhymelab/contratos';
import { eq } from 'drizzle-orm';
import type { Fila } from '../bd/acceso-de-usuario';
import { letra, toma } from '../bd/esquema';
import {
  exigirArchivoId,
  revisarArchivo,
  soltarArchivo,
  usarArchivo,
} from '../biblioteca/archivos';
import { marcasDeFila, type Almacen } from './almacen';

function presentar(fila: Fila<typeof toma>): DatosDeToma {
  const { beatNombre, beatDuracion } = fila;
  return {
    letraId: fila.letraId,
    archivoId: exigirArchivoId(fila),
    duracionSegundos: fila.duracionSegundos,
    inicioDePista: fila.inicioDePista,
    latencia: fila.latencia,
    desfase: fila.desfase,
    beat: {
      pista:
        beatNombre === null || beatDuracion === null
          ? null
          : { nombre: beatNombre, duracion: beatDuracion },
      ajustes: {
        bpm: fila.bpm,
        compas: { pulsos: fila.compasPulsos, figura: fila.compasFigura },
        primerTiempo: fila.primerTiempoSegundos,
        loopActivo: fila.loopActivo,
        loop: { compasInicial: fila.loopCompasInicial, compases: fila.loopCompases },
        velocidad: fila.velocidad,
        tono: fila.tono,
      },
    },
    grabadaEn: fila.grabadaEn.toISOString(),
  };
}

function columnasDe({ letraId, archivoId, beat, ...datos }: DatosDeToma) {
  const { pista, ajustes } = beat;
  return {
    letraId,
    archivoId,
    duracionSegundos: datos.duracionSegundos,
    inicioDePista: datos.inicioDePista,
    latencia: datos.latencia,
    desfase: datos.desfase,
    grabadaEn: new Date(datos.grabadaEn),
    beatNombre: pista?.nombre ?? null,
    beatDuracion: pista?.duracion ?? null,
    bpm: ajustes.bpm,
    compasPulsos: ajustes.compas.pulsos,
    compasFigura: ajustes.compas.figura,
    primerTiempoSegundos: ajustes.primerTiempo,
    loopActivo: ajustes.loopActivo,
    loopCompasInicial: ajustes.loop.compasInicial,
    loopCompases: ajustes.loop.compases,
    velocidad: ajustes.velocidad,
    tono: ajustes.tono,
  };
}

export const almacenDeTomas: Almacen<typeof toma, DatosDeToma> = {
  tabla: toma,
  copiaLosConflictos: false,
  cuota: { vigentes: CUOTAS.tomas, conEliminados: CUOTAS.tomasConEliminadas },

  leerDatos(_acceso, filas) {
    return Promise.resolve(filas.map(presentar));
  },

  async guardar(acceso, id, datos, marcas, previa) {
    const valores = { ...columnasDe(datos), ...marcasDeFila(marcas) };
    if (previa === undefined) {
      await acceso.insertar(toma, [{ id, ...valores, creadoEn: marcas.ahora }]);
    } else {
      await acceso.actualizar(toma, valores, eq(toma.id, id));
    }
    const previo = previa?.archivoId ?? null;
    await usarArchivo(acceso, { previo, nuevo: datos.archivoId, ahora: marcas.ahora });
  },

  async revisar(acceso, { letraId, archivoId }, { previa, ahora }) {
    const [suya] = await acceso.buscar(letra, { donde: eq(letra.id, letraId) });
    if (suya === undefined || suya.eliminadoEn !== null) return 'letra_inexistente';
    const previo = previa?.archivoId ?? null;
    return revisarArchivo(acceso, { clase: 'toma', previo, nuevo: archivoId, ahora });
  },

  /** La fila suelta el archivo, para poder borrar el suyo cuando se borre el objeto. */
  async alEliminar(acceso, id, ahora) {
    const [eliminada] = await acceso.buscar(toma, { donde: eq(toma.id, id) });
    if (eliminada === undefined || eliminada.archivoId === null) return;
    await acceso.actualizar(toma, { archivoId: null }, eq(toma.id, id));
    await soltarArchivo(acceso, eliminada.archivoId, ahora);
  },
};
