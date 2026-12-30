import { CUOTAS, type DatosDePista } from '@rhymelab/contratos';
import { eq } from 'drizzle-orm';
import { pista } from '../bd/esquema';
import {
  exigirArchivoId,
  revisarArchivo,
  soltarArchivo,
  usarArchivo,
} from '../biblioteca/archivos';
import { marcasDeFila, type Almacen } from './almacen';

export const almacenDePistas: Almacen<typeof pista, DatosDePista> = {
  tabla: pista,
  copiaLosConflictos: false,
  cuota: { vigentes: CUOTAS.pistas, conEliminados: CUOTAS.pistasConEliminadas },

  leerDatos(_acceso, filas) {
    const datos = filas.map((fila) => ({
      nombre: fila.nombre,
      archivoId: exigirArchivoId(fila),
      duracionSegundos: fila.duracionSegundos,
      bpm: fila.bpm,
      compas: { pulsos: fila.compasPulsos, figura: fila.compasFigura },
      primerTiempo: fila.primerTiempoSegundos,
    }));
    return Promise.resolve(datos);
  },

  async guardar(acceso, id, datos, marcas, previa) {
    const valores = {
      nombre: datos.nombre,
      archivoId: datos.archivoId,
      duracionSegundos: datos.duracionSegundos,
      bpm: datos.bpm,
      compasPulsos: datos.compas.pulsos,
      compasFigura: datos.compas.figura,
      primerTiempoSegundos: datos.primerTiempo,
      ...marcasDeFila(marcas),
    };
    if (previa === undefined) {
      await acceso.insertar(pista, [{ id, ...valores, creadoEn: marcas.ahora }]);
    } else {
      await acceso.actualizar(pista, valores, eq(pista.id, id));
    }
    const previo = previa?.archivoId ?? null;
    await usarArchivo(acceso, { previo, nuevo: datos.archivoId, ahora: marcas.ahora });
  },

  revisar(acceso, { archivoId }, { previa, ahora }) {
    const previo = previa?.archivoId ?? null;
    return revisarArchivo(acceso, { clase: 'pista', previo, nuevo: archivoId, ahora });
  },

  /** La fila suelta el archivo, para poder borrar el suyo cuando se borre el objeto. */
  async alEliminar(acceso, id, ahora) {
    const [eliminada] = await acceso.buscar(pista, { donde: eq(pista.id, id) });
    if (eliminada === undefined || eliminada.archivoId === null) return;
    await acceso.actualizar(pista, { archivoId: null }, eq(pista.id, id));
    await soltarArchivo(acceso, eliminada.archivoId, ahora);
  },
};
