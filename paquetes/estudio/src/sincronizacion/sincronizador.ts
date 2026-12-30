import type {
  Cambio,
  RegistroInformado,
  RegistroSincronizado,
  RespuestaDeTraida,
  ResultadoDeCambio,
} from '@rhymelab/contratos';
import {
  RECURSOS_SINCRONIZADOS,
  type Almacen,
  type DatosPorRecurso,
  type Novedad,
  type RecursoSincronizado,
  type ResultadoCompleto,
} from '../almacen/tipos';
import { ErrorDeApi } from '../red/cliente';
import { repartirEnLotes } from './lotes';

/** Envíos seguidos que solo repiten registros ya enviados en el mismo ciclo. */
const REPETICIONES_MAXIMAS = 5;

/** Habla con el servidor. Falla con `ErrorDeApi` o `FallaDeConexion`. */
export interface Transporte {
  /** Un resultado por cambio, en el mismo orden. */
  enviar<R extends RecursoSincronizado>(
    recurso: R,
    cambios: readonly Cambio<DatosPorRecurso[R]>[],
  ): Promise<readonly ResultadoDeCambio<DatosPorRecurso[R]>[]>;
  traer<R extends RecursoSincronizado>(
    recurso: R,
    desde: number,
  ): Promise<RespuestaDeTraida<DatosPorRecurso[R]>>;
  leer<R extends RecursoSincronizado>(
    recurso: R,
    id: string,
  ): Promise<RegistroSincronizado<DatosPorRecurso[R]>>;
}

export interface OpcionesDelSincronizador {
  readonly almacen: Pick<Almacen, 'cambios' | 'sincronia'>;
  readonly transporte: Transporte;
  /** Corre cada escritura en la copia local, sin que se cruce con las del usuario. */
  readonly escribir?: (tarea: () => Promise<readonly Novedad[]>) => Promise<void>;
}

/** El servidor no admite el contenido: reenviarlo igual no sirve. */
const esContenidoNoAdmitido = (error: unknown) =>
  error instanceof ErrorDeApi && (error.estado === 400 || error.estado === 413);

/** Un ciclo de sincronización: sube lo pendiente y baja lo nuevo. */
export class Sincronizador {
  readonly #almacen: OpcionesDelSincronizador['almacen'];
  readonly #transporte: Transporte;
  readonly #escribir: NonNullable<OpcionesDelSincronizador['escribir']>;

  constructor({ almacen, transporte, escribir }: OpcionesDelSincronizador) {
    this.#almacen = almacen;
    this.#transporte = transporte;
    this.#escribir = escribir ?? (async (tarea) => void (await tarea()));
  }

  /** Falla si se corta. Lo que quedó a medias se retoma en la próxima ejecución. */
  async ejecutar(): Promise<void> {
    await this.#subir();
    for (const recurso of RECURSOS_SINCRONIZADOS) await this.#bajar(recurso);
  }

  /** Vuelve siempre al primer recurso con cambios: una letra puede necesitar antes su libreta. */
  async #subir(): Promise<void> {
    const vistos = new Set<string>();
    let repeticiones = 0;
    while (repeticiones < REPETICIONES_MAXIMAS) {
      const ids = await this.#subirSiguiente();
      if (ids === null) return;
      repeticiones = ids.every((id) => vistos.has(id)) ? repeticiones + 1 : 0;
      for (const id of ids) vistos.add(id);
    }
  }

  /** Identificadores enviados, o `null` si no queda nada. */
  async #subirSiguiente(): Promise<string[] | null> {
    for (const recurso of RECURSOS_SINCRONIZADOS) {
      const cambios = await this.#almacen.cambios.tomar(recurso);
      if (cambios.length === 0) continue;
      for (const lote of repartirEnLotes(cambios)) await this.#enviar(recurso, lote);
      return cambios.map(({ id }) => id);
    }
    return null;
  }

  async #enviar<R extends RecursoSincronizado>(
    recurso: R,
    lote: readonly Cambio<DatosPorRecurso[R]>[],
  ): Promise<void> {
    let resultados;
    try {
      resultados = await this.#transporte.enviar(recurso, lote);
    } catch (error) {
      if (!esContenidoNoAdmitido(error)) throw error;
      await this.#apartarNoAdmitido(recurso, lote, error);
      return;
    }
    for (const resultado of resultados) {
      const completo = await this.#completar(recurso, resultado);
      await this.#escribir(() => this.#almacen.sincronia.resolver(recurso, completo));
    }
  }

  /** Uno solo puede hacer fallar el envío entero: se prueba de a uno para detener solo ese. */
  async #apartarNoAdmitido<R extends RecursoSincronizado>(
    recurso: R,
    lote: readonly Cambio<DatosPorRecurso[R]>[],
    error: unknown,
  ): Promise<void> {
    const [primero] = lote;
    if (primero === undefined) return;
    if (lote.length === 1) {
      console.warn(`El servidor no admite un registro de ${recurso} (${primero.id}).`, error);
      await this.#almacen.sincronia.detener(primero.idCambio, 'datos_rechazados');
      return;
    }
    for (const cambio of lote) await this.#enviar(recurso, [cambio]);
  }

  async #completar<R extends RecursoSincronizado>(
    recurso: R,
    resultado: ResultadoDeCambio<DatosPorRecurso[R]>,
  ): Promise<ResultadoCompleto<DatosPorRecurso[R]>> {
    if (resultado.estado === 'conflicto') {
      return { ...resultado, actual: await this.#conDatos(recurso, resultado.actual) };
    }
    if (resultado.estado === 'copia_en_conflicto') {
      const copia = await this.#conDatos(recurso, resultado.copia);
      return { ...resultado, copia, actual: await this.#conDatos(recurso, resultado.actual) };
    }
    return resultado;
  }

  #conDatos<R extends RecursoSincronizado>(
    recurso: R,
    registro: RegistroInformado<DatosPorRecurso[R]>,
  ): Promise<RegistroSincronizado<DatosPorRecurso[R]>> {
    if ('datosOmitidos' in registro) return this.#transporte.leer(recurso, registro.id);
    return Promise.resolve(registro);
  }

  async #bajar(recurso: RecursoSincronizado): Promise<void> {
    let desde = await this.#almacen.sincronia.leerCursor(recurso);
    let hayMas = true;
    while (hayMas) {
      const pagina = await this.#transporte.traer(recurso, desde);
      if (pagina.registros.length > 0) {
        await this.#escribir(() => this.#almacen.sincronia.aplicar(recurso, pagina));
      }
      // Un cursor que no avanza pediría la misma página para siempre.
      hayMas = pagina.hayMas && pagina.cursor > desde;
      desde = pagina.cursor;
    }
  }
}
