import type {
  DatosDeLetra,
  DatosDeLibreta,
  RegistroSincronizado,
  RespuestaDeTraida,
} from '@rhymelab/contratos';
import { enTransaccion, esperar } from './base';
import { aLaNube, desdeLaNube, sinArchivoEnLaNube } from './forma-en-la-nube';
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
  fusionarPistas,
  fusionarSesiones,
  fusionarTomas,
  sonIguales,
  type TresVersiones,
} from './fusion';
import { contarRechazo, quitarSubida } from './respaldo';
import {
  RECURSOS_CON_ARCHIVO,
  RECURSOS_SINCRONIZADOS,
  type DatosEnLaNube,
  type DatosPorRecurso,
  type MotivoDeEspera,
  type Novedad,
  type RecursoConArchivo,
  type RecursoLocal,
  type RecursoSincronizado,
  type ResultadoCompleto,
  type ResumenDePendientes,
  type Sincronia,
} from './tipos';
import { VALIDADORES_DE_LA_NUBE } from './validacion';

const CLAVE_DE_LOS_CURSORES = 'cursores';
const ALMACENES = [...RECURSOS_SINCRONIZADOS, 'cambios', 'subidas', 'dispositivo'];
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

const tieneArchivo = (recurso: RecursoLocal): recurso is RecursoConArchivo =>
  (RECURSOS_CON_ARCHIVO as readonly string[]).includes(recurso);

/** Si es una pista o una toma, y su archivo está en este dispositivo. */
function guardaElArchivo(recurso: RecursoLocal, fila: Fila): boolean {
  if (fila.eliminado || !tieneArchivo(recurso)) return false;
  const { archivo, audio } = fila.datos as { archivo?: Blob | null; audio?: Blob | null };
  return (archivo ?? audio ?? null) !== null;
}

/** Las filas guardan datos ya comprobados: el tipo de cada recurso se da por bueno. */
const comoEnLaNube = (recurso: RecursoSincronizado, datos: unknown): unknown =>
  aLaNube(recurso, datos as DatosPorRecurso[RecursoSincronizado]);
const comoAqui = (recurso: RecursoSincronizado, datos: unknown, previos: unknown): unknown =>
  desdeLaNube(
    recurso,
    datos as DatosEnLaNube[RecursoSincronizado],
    (previos ?? undefined) as DatosPorRecurso[RecursoSincronizado] | undefined,
  );

/**
 * El registro tal como lo tiene el servidor, sin nada pendiente. De una pista o una toma se
 * queda el archivo que ya estaba aquí.
 */
function filaDelServidor(recurso: RecursoSincronizado, registro: Registro, previa?: Fila): Fila {
  const { id, version, actualizadoEn } = registro;
  const marcas = { id, version, actualizadoEn, pendiente: false };
  if (registro.eliminado) return { ...marcas, eliminado: true };
  const datos = comoAqui(recurso, registro.datos, datosDeFila(previa));
  return { ...marcas, eliminado: false, datos, ...loConocido(recurso, registro.datos) };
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

/** Es de una pista o una toma cuyo archivo todavía no está en la nube. */
async function esperaSuRespaldo(
  transaccion: IDBTransaction,
  { recurso, id }: FilaDeCambio,
): Promise<boolean> {
  if (!tieneArchivo(recurso)) return false;
  const fila = await leerFila(transaccion, recurso, id);
  if (fila === undefined || fila.eliminado) return false;
  return (fila.datos as { archivoId?: string }).archivoId === undefined;
}

/** Una toma con su audio aquí y algo que el servidor no tiene, aunque sea solo su registro. */
const estaSoloAqui = (toma: Fila): boolean =>
  (toma.pendiente || toma.version === 0) && guardaElArchivo('tomas', toma);

const tieneTomasSoloAqui = async (transaccion: IDBTransaction, letraId: string) =>
  (await tomasDe(transaccion, letraId)).some(estaSoloAqui);

async function tieneLetrasSinSubir(
  transaccion: IDBTransaction,
  libretaId: string,
): Promise<boolean> {
  for (const { id, pendiente } of await letrasDe(transaccion, libretaId)) {
    if (pendiente || (await tieneTomasSoloAqui(transaccion, id))) return true;
  }
  return false;
}

/** Deja lo que hay aquí listo para volver a crearse en el servidor, donde se eliminó. */
const recuperar = (
  transaccion: IDBTransaction,
  recurso: RecursoSincronizado,
  previa: Fila,
  { version }: Registro,
) => escribir(transaccion, recurso, previa.id, { ...previa, version }, previa.datos);

/** La letra ya está en el servidor: sus tomas que la esperaban pueden salir. */
async function liberarTomasDe(transaccion: IDBTransaction, letraId: string): Promise<void> {
  const cambios = transaccion.objectStore('cambios');
  for (const { id: tomaId } of await tomasDe(transaccion, letraId)) {
    for (const cambio of await cambiosDe(transaccion, 'tomas', tomaId)) {
      if (cambio.detenido !== 'letra_inexistente') continue;
      const { orden, idCambio, recurso, id, envio } = cambio;
      await esperar(cambios.put({ orden, idCambio, recurso, id, envio }));
    }
  }
}

/** Un conflicto entre letras no se fusiona: deja una copia. */
type RecursoFusionable = Exclude<RecursoSincronizado, 'letras'>;

const FUSIONES: {
  readonly [R in RecursoFusionable]: (
    versiones: TresVersiones<DatosEnLaNube[R]>,
  ) => DatosEnLaNube[R];
} = {
  libretas: fusionarLibretas,
  ajustes: fusionarAjustes,
  estimulos: fusionarEstimulos,
  sesiones: fusionarSesiones,
  pistas: fusionarPistas,
  tomas: fusionarTomas,
};

/** Todo en la forma de la nube. */
function fusionar(recurso: RecursoFusionable, versiones: TresVersiones<unknown>): unknown {
  // Cada recurso solo guarda sus propios datos, ya comprobados al escribirlos.
  const unir = FUSIONES[recurso] as (versiones: TresVersiones<unknown>) => unknown;
  const fusionado = unir(versiones);
  // Juntas pueden pasar del máximo de palabras: entonces valen las de aquí.
  return VALIDADORES_DE_LA_NUBE[recurso](fusionado).valido ? fusionado : versiones.local;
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
    { registros, cursor }: Pick<RespuestaDeTraida<DatosEnLaNube[R]>, 'registros' | 'cursor'>,
  ): Promise<Novedad[]> {
    return this.#escribiendo(async (transaccion) => {
      const novedades: NovedadSuelta[] = [];
      // El cursor también pasa los registros que esta versión no entiende: vuelven a llegar
      // cuando cambien.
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
    resultado: ResultadoCompleto<DatosEnLaNube[R]>,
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
      const { recurso } = cambio;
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
    const almacenes = [...RECURSOS_CON_ARCHIVO, 'cambios'];
    const propios = await enTransaccion(this.#base, almacenes, 'readonly', async (transaccion) => {
      const cambios = transaccion.objectStore('cambios').getAll() as IDBRequest<FilaDeCambio[]>;
      const contables: FilaDeCambio[] = [];
      for (const cambio of await esperar(cambios)) {
        if (!(await esperaSuRespaldo(transaccion, cambio))) contables.push(cambio);
      }
      return contables;
    });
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
    const resultado = VALIDADORES_DE_LA_NUBE[recurso](registro.datos);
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
    if (recurso === 'tomas' && registro.eliminado && previa?.eliminado === true) {
      // Se borró con su letra en los dos lados: ya no hay nada que enviar.
      await quitarCambiosDe(transaccion, recurso, id);
    }
    if ((await cambiosDe(transaccion, recurso, id)).length > 0) return null;
    if (registro.eliminado && previa !== undefined && !previa.eliminado) {
      if (recurso === 'libretas' && (await tieneLetrasSinSubir(transaccion, id))) {
        // La necesitan: se vuelve a crear en el servidor.
        await recuperar(transaccion, recurso, previa, registro);
        return null;
      }
      if (recurso === 'letras' && (await tieneTomasSoloAqui(transaccion, id))) {
        return this.#conservarLetra(transaccion, previa, registro);
      }
    }

    const tomas = recurso === 'letras' && registro.eliminado ? await tomasDe(transaccion, id) : [];
    const fila = filaDelServidor(recurso, registro, previa);
    await ponerFila(transaccion, recurso, fila);
    if (tomas.length > 0) await borrarTomasDe(transaccion, id);
    const previos = datosDeFila(previa);
    const datos = datosDeFila(fila);
    if (previos === null && datos === null) return null;
    const deshacer = () => this.#deshacer(recurso, registro, previa, tomas);
    return { recurso, id, previos, datos, deshacer };
  }

  /**
   * Se borró en otro dispositivo, que no sabía de las tomas que solo están en este: vuelve con
   * ellas. Las demás ya se borraron allá.
   */
  async #conservarLetra(
    transaccion: IDBTransaction,
    previa: Fila,
    registro: Registro,
  ): Promise<NovedadSuelta> {
    const { id } = previa;
    for (const toma of await tomasDe(transaccion, id)) {
      if (!estaSoloAqui(toma)) await escribir(transaccion, 'tomas', toma.id, toma);
    }
    await recuperar(transaccion, 'letras', previa, registro);
    const { datos } = previa;
    return {
      recurso: 'letras',
      id,
      previos: datos,
      datos,
      conservada: true,
      deshacer: NADA_QUE_DESHACER,
    };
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
    const { recurso, cambio } = enviado;
    const eraEliminacion = cambio.envio?.eliminado === true;
    switch (resultado.estado) {
      case 'aplicado':
        await confirmarCambio(transaccion, cambio, resultado.version);
        // Se hizo lugar: puede que lo que no cabía ahora entre.
        if (eraEliminacion) {
          await liberarCambios(transaccion, ({ detenido }) => detenido === 'cuota_excedida');
        } else if (recurso === 'letras') {
          await liberarTomasDe(transaccion, cambio.id);
        }
        if (tieneArchivo(recurso)) await quitarSubida(transaccion, recurso, cambio.id);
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
    const { recurso, fila } = enviado;
    if (motivo === 'archivo_inexistente' && tieneArchivo(recurso) && guardaElArchivo(recurso, fila)) {
      // Aquí sigue estando: se respalda de nuevo.
      const datos = sinArchivoEnLaNube(fila.datos as DatosPorRecurso[RecursoConArchivo]);
      await contarRechazo(transaccion, recurso, fila.id);
      await volverAEnviar(transaccion, enviado, { datos });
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
    // Si después del borrado se volvió a guardar, lo nuevo sigue como cualquier otro cambio.
    if (cambio.envio?.eliminado === true && fila.eliminado) {
      await quitarCambiosDe(transaccion, recurso, id);
      await ponerFila(transaccion, recurso, filaDelServidor(recurso, actual));
      if (actual.eliminado) return [];
      const datos = comoAqui(recurso, actual.datos, null);
      const novedad = { recurso, id, previos: null, datos, recuperado: true } as const;
      return [{ ...novedad, deshacer: NADA_QUE_DESHACER }];
    }
    // Borrado aquí después de enviarlo, o borrado allá y editado aquí: vale lo de aquí.
    if (fila.eliminado || actual.eliminado) {
      if (!fila.eliminado && tieneArchivo(recurso)) {
        return this.#resolverArchivoBorrado(transaccion, enviado, recurso, actual);
      }
      await volverAEnviar(transaccion, enviado, { version: actual.version });
      return [];
    }
    if (recurso === 'letras') {
      await volverAEnviar(transaccion, enviado);
      return [];
    }

    const local = comoEnLaNube(recurso, fila.datos);
    const fusionado = fusionar(recurso, { base: fila.conocido, local, remoto: actual.datos });
    const datos = comoAqui(recurso, fusionado, fila.datos);
    if (sonIguales(fusionado, actual.datos)) {
      await quitarCambiosDe(transaccion, recurso, id);
      await ponerFila(transaccion, recurso, filaDelServidor(recurso, actual, fila));
    } else {
      const { version } = actual;
      await volverAEnviar(transaccion, enviado, { version, datos, conocido: actual.datos });
    }
    if (sonIguales(fusionado, local)) return [];
    return [{ recurso, id, previos: fila.datos, datos, deshacer: NADA_QUE_DESHACER }];
  }

  /**
   * Una pista o una toma editada aquí y borrada allá, donde también se borró su archivo. Vuelve
   * si el archivo está aquí; si no, no queda qué conservar.
   */
  async #resolverArchivoBorrado(
    transaccion: IDBTransaction,
    enviado: Enviado,
    recurso: RecursoConArchivo,
    actual: Registro,
  ): Promise<NovedadSuelta[]> {
    const { fila } = enviado;
    if (guardaElArchivo(recurso, fila)) {
      const datos = sinArchivoEnLaNube(fila.datos as DatosPorRecurso[RecursoConArchivo]);
      await volverAEnviar(transaccion, enviado, { version: actual.version, datos });
      return [];
    }
    await quitarCambiosDe(transaccion, recurso, fila.id);
    await ponerFila(transaccion, recurso, filaDelServidor(recurso, actual));
    return [
      { recurso, id: fila.id, previos: fila.datos, datos: null, deshacer: NADA_QUE_DESHACER },
    ];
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
        datos: actual.eliminado ? null : actual.datos,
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
