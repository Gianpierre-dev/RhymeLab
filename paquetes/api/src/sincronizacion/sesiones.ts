import { CUOTAS, type DatosDeSesionDeEntrenamiento } from '@rhymelab/contratos';
import { asc, eq, inArray } from 'drizzle-orm';
import { sesionEntrenamiento, sesionEstimulo } from '../bd/esquema';
import { agruparPor, marcasDeFila, type Almacen } from './almacen';

export const almacenDeSesiones: Almacen<
  typeof sesionEntrenamiento,
  DatosDeSesionDeEntrenamiento
> = {
  tabla: sesionEntrenamiento,
  copiaLosConflictos: false,
  cuota: { vigentes: CUOTAS.sesiones, conEliminados: CUOTAS.sesionesConEliminadas },

  async leerDatos(acceso, filas) {
    const ids = filas.map(({ id }) => id);
    const estimulos = await acceso.buscar(sesionEstimulo, {
      donde: inArray(sesionEstimulo.sesionId, ids),
      orden: asc(sesionEstimulo.orden),
    });
    const porSesion = agruparPor(estimulos, ({ sesionId }) => sesionId);
    return filas.map((fila) => ({
      modo: fila.modo,
      intervalo: { unidad: fila.intervaloUnidad, cada: fila.intervaloCada },
      iniciadaEn: fila.iniciadaEn.toISOString(),
      finalizadaEn: fila.finalizadaEn.toISOString(),
      duracionSegundos: fila.duracionSegundos,
      estimulos: (porSesion.get(fila.id) ?? []).map(({ texto }) => texto),
    }));
  },

  async guardar(acceso, id, datos, marcas, previa) {
    const valores = {
      modo: datos.modo,
      intervaloUnidad: datos.intervalo.unidad,
      intervaloCada: datos.intervalo.cada,
      iniciadaEn: new Date(datos.iniciadaEn),
      finalizadaEn: new Date(datos.finalizadaEn),
      duracionSegundos: datos.duracionSegundos,
      ...marcasDeFila(marcas),
    };
    if (previa === undefined) {
      await acceso.insertar(sesionEntrenamiento, [{ id, ...valores, creadoEn: marcas.ahora }]);
    } else {
      await acceso.actualizar(sesionEntrenamiento, valores, eq(sesionEntrenamiento.id, id));
      await acceso.eliminar(sesionEstimulo, eq(sesionEstimulo.sesionId, id));
    }
    await acceso.insertar(
      sesionEstimulo,
      datos.estimulos.map((texto, orden) => ({ sesionId: id, orden, texto })),
    );
  },

  alEliminar: (acceso, id) => acceso.eliminar(sesionEstimulo, eq(sesionEstimulo.sesionId, id)),
};
