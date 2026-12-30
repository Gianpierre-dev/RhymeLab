import type {
  DatosDeLetra,
  DatosDeLibreta,
  RegistroSincronizado,
  RespuestaDeTraida,
} from '@rhymelab/contratos';
import { enTransaccion, esperar } from './base';
import {
  anotarCambio,
  borrarTomasDe,
  buscarCambio,
  cambiosDe,
  confirmarCambio,
  escribir,
  leerFila,
  letrasDe,
  loConocido,
  ponerFila,
  tomasDe,
  type Fila,
  type FilaDeCambio,
} from './filas';
import {
  fusionarAjustes,
  fusionarEstimulos,
  fusionarLibretas,
  fusionarSesiones,
  sonIguales,
  type TresVersiones,
} from './fusion';
import {
  RECURSOS_SINCRONIZADOS,
  type DatosPorRecurso,
  type MotivoDeEspera,
  type Novedad,
  type RecursoLocal,
  type RecursoSincronizado,
  type ResultadoCompleto,
  type ResumenDePendientes,
  type Sincronia,
} from './tipos';
import { VALIDADORES } from './validacion';

const CLAVE_DE_LOS_CURSORES = 'cursores';
const ALMACENES = [...RECURSOS_SINCRONIZADOS, 'tomas', 'cambios', 'dispositivo'];
const LIBRETA_RECUPERADA: DatosDeLibreta = { nombre: 'Letras recuperadas', pronunciaciones: [] };

type Registro = RegistroSincronizado<unknown>;
type Resultado = ResultadoCompleto<unknown>;
type Cursores = Partial<Record<RecursoSincronizado, number>>;
type AlEncontrarDano = (recurso: RecursoLocal, id: string, motivo: string) => void;
/** Una novedad sin comprobar que sus datos sean los de su recurso. */
type NovedadSuelta = Omit<Novedad, 'recurso' | 'previos' | 'datos'> & {
  readonly recurso: RecursoSincronizado;
  readonly previos: unknown;
  readonly datos: unknown;
};

/** Un cambio enviado, con la fila de su registro. */
interface Enviado {
  readonly recurso: RecursoSincronizado;
  readonly cambio: FilaDeCambio;
  readonly fila: Fila;
}

const NADA_QUE_DESHACER = () => Promise.resolve();
const datosDeFila = (fila: Fila | undefined): unknown =>
  fila === undefined || fila.eliminado ? null : fila.datos;
const datosDe = (registro: Registro): unknown => (registro.eliminado ? null : registro.datos);

/** El registro tal como lo tiene el servidor, sin nada pendiente. */
function filaDelServidor(recurso: RecursoSincronizado, registro: Registro): Fila {
  const { id, version, actualizadoEn } = registro;
  const marcas = { id, version, actualizadoEn, pendiente: false };
  if (registro.eliminado) return { ...marcas, eliminado: true };
  const { datos } = registro;
  return { ...marcas, eliminado: false, datos, ...loConocido(recurso, datos) };
}

const quitarCambio = (transaccion: IDBTransaction, { orden }: FilaDeCambio) =>
  esperar(transaccion.objectStore('cambios').delete(orden));

async function quitarCambiosDe(
  transaccion: IDBTransaction,
  recurso: RecursoLocal,
  id: string,
): Promise<void> {
  for (const cambio of await cambiosDe(transaccion, recurso, id)) {
    await quitarCambio(transaccion, cambio);
  }
}

/** Descarta el cambio enviado y deja el registro listo para enviarse con otro `idCambio`. */
async function volverAEnviar(
  transaccion: IDBTransaction,
  { recurso, cambio, fila }: Enviado,
  cambios: Partial<Fila> = {},
  detenido?: MotivoDeEspera,
): Promise<void> {
  await quitarCambio(transaccion, cambio);
  await ponerFila(transaccion, recurso, { ...fila, pendiente: true, ...cambios });
  await anotarCambio(transaccion, recurso, fila.id, detenido);
}

async function liberarCambios(
  transaccion: IDBTransaction,
  convieneLiberar: (cambio: FilaDeCambio) => boolean,
): Promise<void> {
  const cambios = transaccion.objectStore('cambios');
  for (const cambio of await esperar(cambios.getAll() as IDBRequest<FilaDeCambio[]>)) {
    if (cambio.detenido === undefined || !convieneLiberar(cambio)) continue;
    const { orden, idCambio, recurso, id, envio } = cambio;
    await esperar(cambios.put({ orden, idCambio, recurso, id, envio }));
  }
}

/** Un conflicto entre letras no se fusiona: deja una copia. */
type RecursoFusionable = Exclude<RecursoSincronizado, 'letras'>;

const FUSIONES: {
  readonly [R in RecursoFusionable]: (
    versiones: TresVersiones<DatosPorRecurso[R]>,
  ) => DatosPorRecurso[R];
} = {
  libretas: fusionarLibretas,
  ajustes: fusionarAjustes,
  estimulos: fusionarEstimulos,
  sesiones: fusionarSesiones,
};

function fusionar(recurso: RecursoFusionable, fila: Fila, remoto: unknown): unknown {
  // Cada recurso solo guarda sus propios datos, ya comprobados al escribirlos.
  const unir = FUSIONES[recurso] as (versiones: TresVersiones<unknown>) => unknown;
  const fusionado = unir({ base: fila.conocido, local: fila.datos, remoto });
  // Juntas pueden pasar del máximo de palabras: entonces valen las de aquí.
  return VALIDADORES[recurso](fusionado).valido ? fusionado : fila.datos;
}

export class SincroniaLocal implements Sincronia {
  readonly #base: IDBDatabase;
  readonly #alEncontrarDano: AlEncontrarDano | undefined;

  constructor(base: IDBDatabase, alEncontrarDano?: AlEncontrarDano) {
    this.#base = base;
    this.#alEncontrarDano = alEncontrarDano;
  }

  async leerCursor(recurso: RecursoSincronizado): Promise<number> {
    const cursores = await enTransaccion(this.#base, ['dispositivo'], 'readonly', leerCursores);
    return cursores[recurso] ?? 0;
  }

  aplicar<R extends RecursoSincronizado>(
    recurso: R,
    { registros, cursor }: Pick<RespuestaDeTraida<DatosPorRecurso[R]>, 'registros' | 'cursor'>,
  ): Promise<Novedad[]> {
    return this.#escribiendo(async (transaccion) => {
      const novedades: NovedadSuelta[] = [];
      for (const registro of registros) {
        const novedad = await this.#aplicarUno(transaccion, recurso, registro);
        if (novedad !== null) novedades.push(novedad);
      }
      const cursores = { ...(await leerCursores(transaccion)), [recurso]: cursor };
      await esperar(transaccion.objectStore('dispositivo').put(cursores, CLAVE_DE_LOS_CURSORES));
      return novedades;
    });
  }

  resolver<R extends RecursoSincronizado>(
    recurso: R,
    resultado: ResultadoCompleto<DatosPorRecurso[R]>,
  ): Promise<Novedad[]> {
    return this.#escribiendo(async (transaccion) => {
      const cambio = await buscarCambio(transaccion, resultado.idCambio);
      if (cambio === undefined) return [];
      const fila = await leerFila(transaccion, recurso, cambio.id);
      if (fila === undefined) {
        await quitarCambio(transaccion, cambio);
        return [];
      }
      return this.#resolverEnviado(transaccion, { recurso, cambio, fila }, resultado);
    });
  }

  async detener(idCambio: string, motivo: MotivoDeEspera): Promise<void> {
    await this.#escribiendo(async (transaccion) => {
      const cambio = await buscarCambio(transaccion, idCambio);
      if (cambio === undefined) return [];
      const recurso = cambio.recurso as RecursoSincronizado;
      const fila = await leerFila(transaccion, recurso, cambio.id);
      // Se descongela: si el registro cambia, lo nuevo debe poder salir.
      if (fila !== undefined) {
        await volverAEnviar(transaccion, { recurso, cambio, fila }, {}, motivo);
      }
      return [];
    });
  }

  async liberar(): Promise<void> {
    await enTransaccion(this.#base, ['cambios'], 'readwrite', (transaccion) =>
      liberarCambios(transaccion, () => true),
    );
  }

  async resumir(): Promise<ResumenDePendientes> {
    const cambios = await enTransaccion(this.#base, ['cambios'], 'readonly', (transaccion) =>
      esperar(transaccion.objectStore('cambios').getAll() as IDBRequest<FilaDeCambio[]>),
    );
    const sincronizados: readonly RecursoLocal[] = RECURSOS_SINCRONIZADOS;
    const propios = cambios.filter(({ recurso }) => sincronizados.includes(recurso));
    const contar = (filas: readonly FilaDeCambio[]) =>
      new Set(filas.map(({ recurso, id }) => `${recurso} ${id}`)).size;
    return {
      pendientes: contar(propios),
      detenidos: contar(propios.filter(({ detenido }) => detenido !== undefined)),
    };
  }

  #escribiendo(
    tarea: (transaccion: IDBTransaction) => Promise<NovedadSuelta[]>,
  ): Promise<Novedad[]> {
    // Los datos ya pasaron por el validador de su recurso.
    return enTransaccion(this.#base, ALMACENES, 'readwrite', tarea) as Promise<Novedad[]>;
  }

  /** Si esta versión de la app no entiende el registro, es mejor no tocar lo que hay. */
  #seEntiende(recurso: RecursoSincronizado, registro: Registro): boolean {
    if (registro.eliminado) return true;
    const resultado = VALIDADORES[recurso](registro.datos);
    if (!resultado.valido) this.#alEncontrarDano?.(recurso, registro.id, resultado.motivo);
    return resultado.valido;
  }

  async #aplicarUno(
    transaccion: IDBTransaction,
    recurso: RecursoSincronizado,
    registro: Registro,
  ): Promise<NovedadSuelta | null> {
    if (!this.#seEntiende(recurso, registro)) return null;
    const { id } = registro;
    const previa = await leerFila(transaccion, recurso, id);
    if (previa !== undefined && previa.version >= registro.version) return null;
    if ((await cambiosDe(transaccion, recurso, id)).length > 0) return null;
    if (recurso === 'libretas' && registro.eliminado && previa !== undefined && !previa.eliminado) {
      const seConserva = (await letrasDe(transaccion, id)).some(({ pendiente }) => pendiente);
      if (seConserva) {
        // Sus letras con cambios sin subir la necesitan: se vuelve a crear en el servidor.
        await escribir(transaccion, recurso, id, { ...previa, version: registro.version }, previa.datos);
        return null;
      }
    }

    const tomas = recurso === 'letras' && registro.eliminado ? await tomasDe(transaccion, id) : [];
    await ponerFila(transaccion, recurso, filaDelServidor(recurso, registro));
    if (tomas.length > 0) await borrarTomasDe(transaccion, id);
    const previos = datosDeFila(previa);
    const datos = datosDe(registro);
    if (previos === null && datos === null) return null;
    const deshacer = () => this.#deshacer(recurso, registro, previa, tomas);
    return { recurso, id, previos, datos, deshacer };
  }

  async #deshacer(
    recurso: RecursoSincronizado,
    { id, version }: Registro,
    previa: Fila | undefined,
    tomas: readonly Fila[],
  ): Promise<void> {
    await this.#escribiendo(async (transaccion) => {
      const actual = await leerFila(transaccion, recurso, id);
      const sigueIgual = actual?.version === version && !actual.pendiente;
      if (!sigueIgual || previa === undefined) return [];
      await ponerFila(transaccion, recurso, previa);
      for (const toma of tomas) await ponerFila(transaccion, 'tomas', toma);
      return [];
    });
  }

  async #resolverEnviado(
    transaccion: IDBTransaction,
    enviado: Enviado,
    resultado: Resultado,
  ): Promise<NovedadSuelta[]> {
    const { cambio } = enviado;
    const eraEliminacion = cambio.envio?.eliminado === true;
    switch (resultado.estado) {
      case 'aplicado':
        await confirmarCambio(transaccion, cambio, resultado.version);
        // Se hizo lugar: puede que lo que no cabía ahora entre.
        if (eraEliminacion) {
          await liberarCambios(transaccion, ({ detenido }) => detenido === 'cuota_excedida');
        }
        return [];
      case 'inexistente':
        if (eraEliminacion) await confirmarCambio(transaccion, cambio, 0);
        else await volverAEnviar(transaccion, enviado, { version: 0 });
        return [];
      case 'rechazado':
        return this.#resolverRechazo(transaccion, enviado, resultado.motivo);
      case 'conflicto':
        return this.#resolverConflicto(transaccion, enviado, resultado.actual);
      case 'copia_en_conflicto':
        return this.#resolverCopia(transaccion, enviado, resultado.copia, resultado.actual);
    }
  }

  async #resolverRechazo(
    transaccion: IDBTransaction,
    enviado: Enviado,
    motivo: MotivoDeEspera,
  ): Promise<NovedadSuelta[]> {
    if (motivo === 'cambio_reutilizado') {
      await volverAEnviar(transaccion, enviado);
      return [];
    }
    if (motivo !== 'libreta_inexistente') {
      await volverAEnviar(transaccion, enviado, {}, motivo);
      return [];
    }
    if (enviado.fila.eliminado) {
      await volverAEnviar(transaccion, enviado);
      return [];
    }

    const { libretaId } = enviado.fila.datos as DatosDeLetra;
    const cambios = await cambiosDe(transaccion, 'libretas', libretaId);
    if (cambios.some(({ detenido }) => detenido !== undefined)) {
      await volverAEnviar(transaccion, enviado, {}, 'cuota_excedida');
      return [];
    }
    const novedades = await this.#recuperarLibreta(transaccion, libretaId);
    await volverAEnviar(transaccion, enviado);
    return novedades;
  }

  /** El servidor no tiene la libreta de una letra: se vuelve a enviar, con lo que se sepa de ella. */
  async #recuperarLibreta(transaccion: IDBTransaction, id: string): Promise<NovedadSuelta[]> {
    const libreta = await leerFila(transaccion, 'libretas', id);
    const previos = datosDeFila(libreta);
    const datos = previos ?? libreta?.conocido ?? LIBRETA_RECUPERADA;
    await escribir(transaccion, 'libretas', id, libreta, datos);
    if (previos !== null) return [];
    return [{ recurso: 'libretas', id, previos, datos, deshacer: NADA_QUE_DESHACER }];
  }

  async #resolverConflicto(
    transaccion: IDBTransaction,
    enviado: Enviado,
    actual: Registro,
  ): Promise<NovedadSuelta[]> {
    const { recurso, cambio, fila } = enviado;
    if (!this.#seEntiende(recurso, actual)) {
      await volverAEnviar(transaccion, enviado, {}, 'datos_rechazados');
      return [];
    }
    const { id } = fila;
    if (cambio.envio?.eliminado === true) {
      await quitarCambiosDe(transaccion, recurso, id);
      await ponerFila(transaccion, recurso, filaDelServidor(recurso, actual));
      if (actual.eliminado) return [];
      const novedad = { recurso, id, previos: null, datos: actual.datos, recuperado: true } as const;
      return [{ ...novedad, deshacer: NADA_QUE_DESHACER }];
    }
    // Borrado aquí después de enviarlo, o borrado allá y editado aquí: vale lo de aquí.
    if (fila.eliminado || actual.eliminado) {
      await volverAEnviar(transaccion, enviado, { version: actual.version });
      return [];
    }
    if (recurso === 'letras') {
      await volverAEnviar(transaccion, enviado);
      return [];
    }

    const datos = fusionar(recurso, fila, actual.datos);
    if (sonIguales(datos, actual.datos)) {
      await quitarCambiosDe(transaccion, recurso, id);
      await ponerFila(transaccion, recurso, filaDelServidor(recurso, actual));
    } else {
      const { version } = actual;
      await volverAEnviar(transaccion, enviado, { version, datos, conocido: actual.datos });
    }
    if (sonIguales(datos, fila.datos)) return [];
    return [{ recurso, id, previos: fila.datos, datos, deshacer: NADA_QUE_DESHACER }];
  }

  /** La letra queda como en el servidor, y lo escrito aquí, incluido lo último, en la copia. */
  async #resolverCopia(
    transaccion: IDBTransaction,
    enviado: Enviado,
    copia: Registro,
    actual: Registro,
  ): Promise<NovedadSuelta[]> {
    const { cambio, fila } = enviado;
    if (!this.#seEntiende('letras', copia) || !this.#seEntiende('letras', actual)) {
      await volverAEnviar(transaccion, enviado, {}, 'datos_rechazados');
      return [];
    }
    const { id } = fila;
    const siguioEscribiendo =
      !fila.eliminado &&
      (await cambiosDe(transaccion, 'letras', id)).some(({ orden }) => orden !== cambio.orden);
    await quitarCambiosDe(transaccion, 'letras', id);

    const yaRecibida = await leerFila(transaccion, 'letras', copia.id);
    if (yaRecibida === undefined) {
      await ponerFila(transaccion, 'letras', filaDelServidor('letras', copia));
    }
    if (siguioEscribiendo) {
      const datos = { ...(fila.datos as DatosDeLetra), copiaDe: id };
      const previa = await leerFila(transaccion, 'letras', copia.id);
      await escribir(transaccion, 'letras', copia.id, previa, datos);
    }

    if (actual.eliminado) {
      for (const toma of await tomasDe(transaccion, id)) {
        const datos = { ...(toma.datos as DatosPorRecurso['tomas']), letraId: copia.id };
        await escribir(transaccion, 'tomas', toma.id, toma, datos);
      }
    }
    await ponerFila(transaccion, 'letras', filaDelServidor('letras', actual));
    return [
      {
        recurso: 'letras',
        id,
        previos: datosDeFila(fila),
        datos: datosDe(actual),
        copiaId: copia.id,
        deshacer: NADA_QUE_DESHACER,
      },
    ];
  }
}

async function leerCursores(transaccion: IDBTransaction): Promise<Cursores> {
  const guardados = await esperar(
    transaccion.objectStore('dispositivo').get(CLAVE_DE_LOS_CURSORES) as IDBRequest<
      Cursores | undefined
    >,
  );
  return guardados ?? {};
}
