import { CUOTAS, type DatosDeLetra } from '@rhymelab/contratos';
import { asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { AccesoDeUsuario, Fila } from '../bd/acceso-de-usuario';
import {
  acentoForzado,
  enlaceCompartido,
  letra,
  letraVersion,
  libreta,
  rimaManual,
  rimaManualRango,
  toma,
} from '../bd/esquema';
import { normalizar } from '../busqueda/normalizar';
import { agruparPor, marcasDeFila, type Almacen, type MarcasDeGuardado } from './almacen';

const MINIMO_ENTRE_VERSIONES = 5 * 60_000;

type Correcciones = Pick<DatosDeLetra, 'rimasManuales' | 'acentosForzados'>;

async function reemplazarCorrecciones(
  acceso: AccesoDeUsuario,
  letraId: string,
  { rimasManuales, acentosForzados }: Correcciones,
): Promise<void> {
  // Los rangos se borran en cascada con su rima.
  await acceso.eliminar(rimaManual, eq(rimaManual.letraId, letraId));
  await acceso.eliminar(acentoForzado, eq(acentoForzado.letraId, letraId));
  await acceso.insertar(
    rimaManual,
    rimasManuales.map((_, orden) => ({ letraId, orden })),
  );
  await acceso.insertar(
    rimaManualRango,
    rimasManuales.flatMap((rangos, rimaOrden) =>
      rangos.map((rango, orden) => ({ ...rango, letraId, rimaOrden, orden })),
    ),
  );
  await acceso.insertar(
    acentoForzado,
    acentosForzados.map((acento, orden) => ({ ...acento, letraId, orden })),
  );
}

type VersionGuardada = Fila<typeof letraVersion>;

/** Si la letra, tal como está, ya es la última versión de su historial. */
function estaEnElHistorial(actual: Fila<typeof letra>, ultima: VersionGuardada | undefined): boolean {
  if (ultima === undefined) return false;
  if (ultima.version === actual.version) return true;
  return ultima.titulo === actual.titulo && ultima.texto === actual.texto;
}

/**
 * Agrega lo que se guarda al historial, a lo sumo cada cinco minutos. Restaurar no
 * espera: quien restaura no está escribiendo, y lo que reemplaza podría no tener
 * versión propia. Por eso guarda las dos, la reemplazada y la restaurada.
 */
async function guardarVersion(
  acceso: AccesoDeUsuario,
  letraId: string,
  { titulo, texto }: DatosDeLetra,
  { version, ahora, restaura }: MarcasDeGuardado,
  previa: Fila<typeof letra> | undefined,
): Promise<void> {
  const [ultima] = await acceso.buscar(letraVersion, {
    donde: eq(letraVersion.letraId, letraId),
    orden: desc(letraVersion.version),
    limite: 1,
  });
  const transcurrido = ahora.getTime() - (ultima?.creadoEn.getTime() ?? -Infinity);
  const restaurando = restaura !== undefined;
  if (!restaurando && transcurrido < MINIMO_ENTRE_VERSIONES) return;

  if (restaurando && previa !== undefined && !estaEnElHistorial(previa, ultima)) {
    const reemplazada = { version: previa.version, titulo: previa.titulo, texto: previa.texto };
    await acceso.insertar(letraVersion, [
      { letraId, ...reemplazada, creadoEn: previa.actualizadoEn },
    ]);
  }
  await acceso.insertar(letraVersion, [{ letraId, version, titulo, texto, creadoEn: ahora }]);
  await acceso.descartarVersionesAntiguas(letraId, CUOTAS.versionesPorLetra, restaura);
}

export const almacenDeLetras: Almacen<typeof letra, DatosDeLetra> = {
  tabla: letra,
  copiaLosConflictos: true,
  cuota: { vigentes: CUOTAS.letras, conEliminados: CUOTAS.letrasConEliminadas },

  async leerDatos(acceso, filas) {
    const ids = filas.map(({ id }) => id);
    const rangos = await acceso.buscar(rimaManualRango, {
      donde: inArray(rimaManualRango.letraId, ids),
      orden: asc(rimaManualRango.orden),
    });
    const acentos = await acceso.buscar(acentoForzado, {
      donde: inArray(acentoForzado.letraId, ids),
      orden: asc(acentoForzado.orden),
    });

    const rangosPorLetra = agruparPor(rangos, ({ letraId }) => letraId);
    const acentosPorLetra = agruparPor(acentos, ({ letraId }) => letraId);
    return filas.map(({ id, libretaId, titulo, texto, copiaDe }) => {
      const rimas = agruparPor(rangosPorLetra.get(id) ?? [], (r) => String(r.rimaOrden));
      return {
        libretaId,
        titulo,
        texto,
        rimasManuales: [...rimas]
          .sort(([a], [b]) => Number(a) - Number(b))
          .map(([, suyos]) => suyos.map(({ inicio, fin }) => ({ inicio, fin }))),
        acentosForzados: (acentosPorLetra.get(id) ?? []).map(({ inicio, fin, tonica }) => ({
          inicio,
          fin,
          tonica,
        })),
        copiaDe,
      };
    });
  },

  async guardar(acceso, id, datos, marcas, previa) {
    const { libretaId, titulo, texto } = datos;
    const valores = { libretaId, titulo, texto, ...marcasDeFila(marcas) };
    // El cliente puede quitar la marca de copia, pero no ponerla ni cambiarla.
    if (previa === undefined) {
      const copiaDe = marcas.copiaDe ?? null;
      await acceso.insertar(letra, [{ id, ...valores, copiaDe, creadoEn: marcas.ahora }]);
    } else {
      const copiaDe = datos.copiaDe === null ? null : previa.copiaDe;
      await acceso.actualizar(letra, { ...valores, copiaDe }, eq(letra.id, id));
    }
    await reemplazarCorrecciones(acceso, id, datos);
    await guardarVersion(acceso, id, datos, marcas, previa);
    await acceso.indexarLetra(id, normalizar(titulo), normalizar(texto));
  },

  /** Recuperar una letra eliminada no debe volver a publicarla. Sus tomas se van con ella. */
  async alEliminar(acceso, id, ahora) {
    const { letraId, revocadoEn } = enlaceCompartido;
    const activos = sql`${eq(letraId, id)} and ${isNull(revocadoEn)}`;
    await acceso.actualizar(enlaceCompartido, { revocadoEn: ahora }, activos);
    await acceso.eliminarTomas(eq(toma.letraId, id), ahora);
  },

  async revisar(acceso, { libretaId, texto }) {
    if (texto.length > CUOTAS.caracteresPorLetra) return 'cuota_excedida';
    const [suya] = await acceso.buscar(libreta, { donde: eq(libreta.id, libretaId) });
    return suya === undefined || suya.eliminadoEn !== null ? 'libreta_inexistente' : null;
  },
};
