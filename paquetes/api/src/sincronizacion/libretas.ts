import { CUOTAS, type DatosDeLibreta } from '@rhymelab/contratos';
import { asc, eq, inArray } from 'drizzle-orm';
import type { AccesoDeUsuario } from '../bd/acceso-de-usuario';
import { libreta, pronunciacionSilaba, pronunciacionUsuario } from '../bd/esquema';
import { agruparPor, marcasDeFila, type Almacen } from './almacen';

type Pronunciaciones = DatosDeLibreta['pronunciaciones'];

async function reemplazarDiccionario(
  acceso: AccesoDeUsuario,
  libretaId: string,
  pronunciaciones: Pronunciaciones,
): Promise<void> {
  // Las sílabas se borran en cascada con su palabra.
  await acceso.eliminar(pronunciacionUsuario, eq(pronunciacionUsuario.libretaId, libretaId));
  await acceso.insertar(
    pronunciacionUsuario,
    pronunciaciones.map(({ palabra }, orden) => ({ libretaId, palabra, orden })),
  );
  await acceso.insertar(
    pronunciacionSilaba,
    pronunciaciones.flatMap(({ palabra, silabas }) =>
      silabas.map((silaba, orden) => ({ ...silaba, libretaId, palabra, orden })),
    ),
  );
}

export const almacenDeLibretas: Almacen<typeof libreta, DatosDeLibreta> = {
  tabla: libreta,
  copiaLosConflictos: false,
  cuota: { vigentes: CUOTAS.libretas, conEliminados: CUOTAS.libretasConEliminadas },

  async leerDatos(acceso, filas) {
    const ids = filas.map(({ id }) => id);
    const palabras = await acceso.buscar(pronunciacionUsuario, {
      donde: inArray(pronunciacionUsuario.libretaId, ids),
      orden: asc(pronunciacionUsuario.orden),
    });
    const silabas = await acceso.buscar(pronunciacionSilaba, {
      donde: inArray(pronunciacionSilaba.libretaId, ids),
      orden: asc(pronunciacionSilaba.orden),
    });

    const palabrasPorLibreta = agruparPor(palabras, ({ libretaId }) => libretaId);
    const silabasPorPalabra = agruparPor(silabas, (s) => `${s.libretaId}:${s.palabra}`);
    return filas.map(({ id, nombre }) => ({
      nombre,
      pronunciaciones: (palabrasPorLibreta.get(id) ?? []).map(({ palabra }) => ({
        palabra,
        silabas: (silabasPorPalabra.get(`${id}:${palabra}`) ?? []).map(
          ({ fonemas, nucleo, tonica, letras }) => ({ fonemas, nucleo, tonica, letras }),
        ),
      })),
    }));
  },

  async guardar(acceso, id, { nombre, pronunciaciones }, marcas, previa) {
    const valores = { nombre, ...marcasDeFila(marcas) };
    if (previa === undefined) {
      await acceso.insertar(libreta, [{ id, ...valores, creadoEn: marcas.ahora }]);
    } else {
      await acceso.actualizar(libreta, valores, eq(libreta.id, id));
    }
    await reemplazarDiccionario(acceso, id, pronunciaciones);
  },

  alEliminar: (acceso, id, ahora) => acceso.eliminarLetrasDe(id, ahora),
};
