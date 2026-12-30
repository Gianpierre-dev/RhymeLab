import type { DatosDeAjuste } from '@rhymelab/contratos';
import { eq } from 'drizzle-orm';
import { ajusteUsuario } from '../bd/esquema';
import { marcasDeFila, type Almacen } from './almacen';

export const almacenDeAjustes: Almacen<typeof ajusteUsuario, DatosDeAjuste> = {
  tabla: ajusteUsuario,
  copiaLosConflictos: false,

  leerDatos(_acceso, filas) {
    return Promise.resolve(
      filas.map(({ perfil, tolerancia, alcanceVersos }) => ({
        perfil,
        tolerancia,
        alcanceVersos: alcanceVersos ?? 'todo',
      })),
    );
  },

  async guardar(acceso, id, { perfil, tolerancia, alcanceVersos }, marcas, previa) {
    const valores = {
      perfil,
      tolerancia,
      alcanceVersos: alcanceVersos === 'todo' ? null : alcanceVersos,
      ...marcasDeFila(marcas),
    };
    if (previa === undefined) {
      await acceso.insertar(ajusteUsuario, [{ id, ...valores, creadoEn: marcas.ahora }]);
      return;
    }
    await acceso.actualizar(ajusteUsuario, valores, eq(ajusteUsuario.id, id));
  },
};
