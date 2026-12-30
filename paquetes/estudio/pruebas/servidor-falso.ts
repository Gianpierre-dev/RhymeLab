import type {
  Cambio,
  MotivoDeRechazo,
  RegistroInformado,
  RegistroSincronizado,
  RespuestaDeTraida,
  ResultadoDeCambio,
} from '@rhymelab/contratos';
import type { DatosEnLaNube, RecursoSincronizado } from '../src/almacen/tipos';
import { ErrorDeApi, FallaDeConexion } from '../src/red/cliente';
import type { Transporte } from '../src/sincronizacion/sincronizador';

interface FilaDelServidor {
  readonly recurso: RecursoSincronizado;
  readonly id: string;
  version: number;
  numero: number;
  datos: unknown;
}

interface Envio {
  readonly recurso: RecursoSincronizado;
  readonly cambios: readonly Cambio<unknown>[];
}

/**
 * Servidor de un solo usuario en memoria, con las reglas del contrato de sincronización.
 * `falla` corta la próxima petición antes de atenderla, o después sin que llegue la respuesta.
 */
export class ServidorFalso implements Transporte {
  readonly filas = new Map<string, FilaDelServidor>();
  readonly envios: Envio[] = [];
  /** Los confirmados que una pista o una toma puede usar. */
  readonly archivos = new Set<string>();
  registrosPorPagina = 100;
  /** Responde los conflictos sin su contenido, como cuando la respuesta pesa demasiado. */
  omiteDatos = false;
  maximoDeLetras = Infinity;
  falla: 'antes' | 'despues' | 'sesion' | null = null;
  /** Rechaza el envío entero si contiene este registro. */
  idNoAdmitido: string | null = null;
  paginasServidas = 0;
  /** Se llama con cada envío ya atendido, antes de responderlo. */
  alAtender: () => Promise<void> = () => Promise.resolve();

  readonly #aplicados = new Map<string, { huella: string; resultado: { version: number; copiaId?: string } }>();
  #numero = 0;

  async enviar<R extends RecursoSincronizado>(
    recurso: R,
    cambios: readonly Cambio<DatosEnLaNube[R]>[],
  ): Promise<ResultadoDeCambio<DatosEnLaNube[R]>[]> {
    this.#cortar('antes');
    this.envios.push(structuredClone({ recurso, cambios }));
    if (cambios.some(({ id }) => id === this.idNoAdmitido)) {
      throw new ErrorDeApi(400, 'datos_invalidos', 'Revisa los datos enviados.');
    }
    const resultados = cambios.map((cambio) => this.#aplicar(recurso, cambio));
    await this.alAtender();
    this.#cortar('despues');
    return resultados as ResultadoDeCambio<DatosEnLaNube[R]>[];
  }

  traer<R extends RecursoSincronizado>(
    recurso: R,
    desde: number,
  ): Promise<RespuestaDeTraida<DatosEnLaNube[R]>> {
    this.#cortar('antes');
    this.paginasServidas += 1;
    const siguientes = [...this.filas.values()]
      .filter((fila) => fila.recurso === recurso && fila.numero > desde)
      .toSorted((una, otra) => una.numero - otra.numero);
    const pagina = siguientes.slice(0, this.registrosPorPagina);
    return Promise.resolve({
      registros: pagina.map((fila) => presentar<R>(fila)),
      cursor: pagina.at(-1)?.numero ?? desde,
      hayMas: siguientes.length > pagina.length,
    });
  }

  leer<R extends RecursoSincronizado>(
    recurso: R,
    id: string,
  ): Promise<RegistroSincronizado<DatosEnLaNube[R]>> {
    return Promise.resolve(presentar<R>(this.#fila(recurso, id)));
  }

  /** Lo que haría otro dispositivo ya sincronizado: escribe sobre la versión actual. */
  escribir<R extends RecursoSincronizado>(
    recurso: R,
    id: string,
    datos: DatosEnLaNube[R] | null,
  ): void {
    const anterior = this.#archivoDe(recurso, id);
    const { archivoId } = (datos ?? {}) as { archivoId?: string };
    if (anterior !== undefined && anterior !== archivoId) this.archivos.delete(anterior);
    this.#guardar(recurso, id, datos);
    if (datos !== null) return;
    if (recurso === 'libretas') this.#borrarLosDe('letras', 'libretaId', id);
    if (recurso === 'letras') this.#borrarLosDe('tomas', 'letraId', id);
  }

  confirmarArchivo(): string {
    const id = crypto.randomUUID();
    this.archivos.add(id);
    return id;
  }

  #archivoDe(recurso: RecursoSincronizado, id: string): string | undefined {
    const datos = this.filas.get(`${recurso}:${id}`)?.datos as { archivoId?: string } | null | undefined;
    return datos?.archivoId;
  }

  #borrarLosDe(recurso: 'letras' | 'tomas', campo: string, id: string): void {
    for (const fila of [...this.filas.values()]) {
      const datos = fila.datos as Record<string, unknown> | null;
      if (fila.recurso === recurso && datos?.[campo] === id) this.escribir(recurso, fila.id, null);
    }
  }

  datosDe<R extends RecursoSincronizado>(recurso: R, id: string): DatosEnLaNube[R] | null {
    return (this.filas.get(`${recurso}:${id}`)?.datos ?? null) as DatosEnLaNube[R] | null;
  }

  textos(): string[] {
    return [...this.filas.values()]
      .filter(({ recurso, datos }) => recurso === 'letras' && datos !== null)
      .map(({ datos }) => (datos as { texto: string }).texto)
      .toSorted();
  }

  #cortar(momento: 'antes' | 'despues'): void {
    if (this.falla === 'sesion') throw new ErrorDeApi(401, 'sin_sesion', 'Inicia sesión.');
    if (this.falla !== momento) return;
    this.falla = null;
    throw new FallaDeConexion('Sin conexión');
  }

  #fila(recurso: RecursoSincronizado, id: string): FilaDelServidor {
    const fila = this.filas.get(`${recurso}:${id}`);
    if (fila === undefined) throw new Error(`Falta ${recurso} ${id}`);
    return fila;
  }

  #guardar(recurso: RecursoSincronizado, id: string, datos: unknown): number {
    this.#numero += 1;
    const version = (this.filas.get(`${recurso}:${id}`)?.version ?? 0) + 1;
    const fila = { recurso, id, version, numero: this.#numero, datos: structuredClone(datos) };
    this.filas.set(`${recurso}:${id}`, fila);
    return version;
  }

  #aplicar(recurso: RecursoSincronizado, cambio: Cambio<unknown>): ResultadoDeCambio<unknown> {
    const { idCambio, id, versionConocida } = cambio;
    const huella = JSON.stringify([recurso, cambio]);
    const aplicado = this.#aplicados.get(idCambio);
    if (aplicado !== undefined) {
      const { version, copiaId } = aplicado.resultado;
      if (aplicado.huella !== huella) return this.#rechazar(cambio, 'cambio_reutilizado');
      if (copiaId !== undefined) return this.#informarCopia(cambio, copiaId);
      return { idCambio, id, estado: 'aplicado', version };
    }

    const previa = this.filas.get(`${recurso}:${id}`);
    if (previa === undefined && (versionConocida > 0 || cambio.eliminado)) {
      return { idCambio, id, estado: 'inexistente' };
    }
    if (cambio.eliminado && previa?.datos === null) {
      return { idCambio, id, estado: 'aplicado', version: previa.version };
    }
    const hayConflicto = previa !== undefined && previa.version !== versionConocida;
    if (hayConflicto && (cambio.eliminado || recurso !== 'letras')) {
      return { idCambio, id, estado: 'conflicto', actual: this.#informar(recurso, id) };
    }

    const motivo = cambio.eliminado ? null : this.#motivoDeRechazo(recurso, cambio.datos, previa);
    if (motivo !== null) return this.#rechazar(cambio, motivo);

    if (hayConflicto && !cambio.eliminado) {
      const copiaId = crypto.randomUUID();
      const datos = { ...(cambio.datos as object), copiaDe: id };
      this.#aplicados.set(idCambio, {
        huella,
        resultado: { version: this.#guardar(recurso, copiaId, datos), copiaId },
      });
      return this.#informarCopia(cambio, copiaId);
    }
    if (cambio.eliminado) this.escribir(recurso, id, null);
    else this.escribir(recurso, id, cambio.datos as DatosEnLaNube[typeof recurso]);
    const { version } = this.#fila(recurso, id);
    this.#aplicados.set(idCambio, { huella, resultado: { version } });
    return { idCambio, id, estado: 'aplicado', version };
  }

  #motivoDeRechazo(
    recurso: RecursoSincronizado,
    datos: unknown,
    previa: FilaDelServidor | undefined,
  ): MotivoDeRechazo | null {
    if (recurso === 'pistas' || recurso === 'tomas') {
      return this.#motivoDelArchivo(datos as { archivoId: string; letraId?: string });
    }
    if (recurso !== 'letras') return null;
    const { libretaId } = datos as { libretaId: string };
    if ((this.filas.get(`libretas:${libretaId}`)?.datos ?? null) === null) {
      return 'libreta_inexistente';
    }
    const esNueva = previa === undefined || previa.datos === null;
    return esNueva && this.textos().length >= this.maximoDeLetras ? 'cuota_excedida' : null;
  }

  #motivoDelArchivo({ archivoId, letraId }: { archivoId: string; letraId?: string }) {
    if (letraId !== undefined && (this.filas.get(`letras:${letraId}`)?.datos ?? null) === null) {
      return 'letra_inexistente';
    }
    return this.archivos.has(archivoId) ? null : 'archivo_inexistente';
  }

  #rechazar(
    { idCambio, id }: Cambio<unknown>,
    motivo: MotivoDeRechazo,
  ): ResultadoDeCambio<unknown> {
    return { idCambio, id, estado: 'rechazado', motivo };
  }

  #informarCopia({ idCambio, id }: Cambio<unknown>, copiaId: string): ResultadoDeCambio<unknown> {
    const [copia, actual] = [this.#informar('letras', copiaId), this.#informar('letras', id)];
    return { idCambio, id, estado: 'copia_en_conflicto', copia, actual };
  }

  #informar(recurso: RecursoSincronizado, id: string): RegistroInformado<unknown> {
    const registro = presentar(this.#fila(recurso, id));
    if (!this.omiteDatos || registro.eliminado) return registro;
    const { version, actualizadoEn } = registro;
    return { id, version, actualizadoEn, eliminado: false, datosOmitidos: true };
  }
}

function presentar<R extends RecursoSincronizado>({
  id,
  version,
  datos,
}: FilaDelServidor): RegistroSincronizado<DatosEnLaNube[R]> {
  const marcas = { id, version, actualizadoEn: '2026-12-29T10:00:00.000Z' };
  if (datos === null) return { ...marcas, eliminado: true };
  return { ...marcas, eliminado: false, datos: structuredClone(datos) as DatosEnLaNube[R] };
}
