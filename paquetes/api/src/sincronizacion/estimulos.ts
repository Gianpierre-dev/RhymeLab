import { CUOTAS, type DatosDeEstimulo } from '@rhymelab/contratos';
import { eq } from 'drizzle-orm';
import { estimulo } from '../bd/esquema';
import { marcasDeFila, type Almacen } from './almacen';

export const almacenDeEstimulos: Almacen<typeof estimulo, DatosDeEstimulo> = {
  tabla: estimulo,
  copiaLosConflictos: false,
  cuota: { vigentes: CUOTAS.estimulos, conEliminados: CUOTAS.estimulosConEliminados },

  leerDatos(_acceso, filas) {
    return Promise.resolve(filas.map(({ modo, texto }) => ({ modo, texto })));
  },

  async guardar(acceso, id, { modo, texto }, marcas, previa) {
    const valores = { modo, texto, ...marcasDeFila(marcas) };
    if (previa === undefined) {
      await acceso.insertar(estimulo, [{ id, ...valores, creadoEn: marcas.ahora }]);
      return;
    }
    await acceso.actualizar(estimulo, valores, eq(estimulo.id, id));
  },
};
