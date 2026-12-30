import type { RespuestaDeBusqueda, ResultadoDeBusqueda } from '@rhymelab/contratos';
import { ErrorDeApi, FallaDeConexion } from '../red/cliente';
import { mensajeDeError } from '../red/mensajes';

export type Buscar = (
  texto: string,
  desde: number,
  senal: AbortSignal,
) => Promise<RespuestaDeBusqueda>;

interface ListaDeResultados {
  readonly fase: 'lista';
  readonly texto: string;
  readonly resultados: readonly ResultadoDeBusqueda[];
  readonly hayMas: boolean;
  /** Se buscó en la copia local y no en la cuenta. */
  readonly enEsteDispositivo: boolean;
  readonly cargandoMas: boolean;
  /** Por qué no llegó la página siguiente. */
  readonly fallo: string;
}

export type EstadoDeBusqueda =
  | { readonly fase: 'inicio' }
  | { readonly fase: 'buscando' }
  | ListaDeResultados
  | { readonly fase: 'error'; readonly motivo: string };

export interface OpcionesDeConsulta {
  /** `null` sin cuenta. */
  readonly enServidor: Buscar | null;
  readonly enLocal: Buscar;
  readonly alCambiar: (estado: EstadoDeBusqueda) => void;
}

/** Milisegundos desde la última pulsación. */
const ESPERA = 300;

/** Sin red o sin sesión, la copia local todavía puede responder. */
const seBuscaEnLocal = (error: unknown) =>
  error instanceof FallaDeConexion || (error instanceof ErrorDeApi && error.estado === 401);

function sumar(
  previos: readonly ResultadoDeBusqueda[],
  nuevos: readonly ResultadoDeBusqueda[],
): ResultadoDeBusqueda[] {
  // Si una letra cambió de lugar entre página y página, puede venir otra vez.
  const vistos = new Set(previos.map(({ id }) => id));
  return [...previos, ...nuevos.filter(({ id }) => !vistos.has(id))];
}

/** Busca lo que se escribe, de a una consulta: cada una cancela a la anterior. */
export class ConsultaDeLetras {
  readonly #opciones: OpcionesDeConsulta;
  #estado: EstadoDeBusqueda = { fase: 'inicio' };
  #espera: ReturnType<typeof setTimeout> | undefined;
  #enCurso: AbortController | null = null;
  /** Cuántos resultados entregó la fuente, contando los repetidos. */
  #recibidos = 0;

  constructor(opciones: OpcionesDeConsulta) {
    this.#opciones = opciones;
  }

  escribir(escrito: string): void {
    this.cancelar();
    const texto = escrito.trim();
    if (texto === '') {
      this.#avisar({ fase: 'inicio' });
      return;
    }
    this.#espera = setTimeout(() => void this.#buscar(texto), ESPERA);
  }

  /** Suma la página siguiente, de la misma fuente que las anteriores. */
  async verMas(): Promise<void> {
    const lista = this.#estado;
    if (lista.fase !== 'lista' || !lista.hayMas || lista.cargandoMas) return;
    const { senal, vigente } = this.#empezar();
    const { enServidor, enLocal } = this.#opciones;
    const fuente = lista.enEsteDispositivo ? enLocal : (enServidor ?? enLocal);
    this.#avisar({ ...lista, cargandoMas: true, fallo: '' });
    try {
      const { resultados, hayMas } = await fuente(lista.texto, this.#recibidos, senal);
      if (!vigente()) return;
      this.#recibidos += resultados.length;
      this.#avisar({ ...lista, resultados: sumar(lista.resultados, resultados), hayMas, fallo: '' });
    } catch (error) {
      if (vigente()) this.#avisar({ ...lista, fallo: mensajeDeError(error) });
    }
  }

  cancelar(): void {
    clearTimeout(this.#espera);
    this.#enCurso?.abort();
    this.#enCurso = null;
  }

  async #buscar(texto: string): Promise<void> {
    const { senal, vigente } = this.#empezar();
    this.#avisar({ fase: 'buscando' });
    try {
      const { respuesta, enEsteDispositivo } = await this.#consultar(texto, senal);
      if (!vigente()) return;
      this.#recibidos = respuesta.resultados.length;
      this.#avisar({
        fase: 'lista',
        texto,
        ...respuesta,
        enEsteDispositivo,
        cargandoMas: false,
        fallo: '',
      });
    } catch (error) {
      if (vigente()) this.#avisar({ fase: 'error', motivo: mensajeDeError(error) });
    }
  }

  async #consultar(texto: string, senal: AbortSignal) {
    const { enServidor, enLocal } = this.#opciones;
    if (enServidor !== null) {
      try {
        return { respuesta: await enServidor(texto, 0, senal), enEsteDispositivo: false };
      } catch (error) {
        if (!seBuscaEnLocal(error)) throw error;
      }
    }
    return { respuesta: await enLocal(texto, 0, senal), enEsteDispositivo: true };
  }

  #empezar() {
    const control = new AbortController();
    this.#enCurso = control;
    return { senal: control.signal, vigente: () => !control.signal.aborted };
  }

  #avisar(estado: EstadoDeBusqueda): void {
    this.#estado = estado;
    this.#opciones.alCambiar(estado);
  }
}
