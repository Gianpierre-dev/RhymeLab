import {
  esquemaRespuestaDeRimas,
  type ParametrosDeRimas,
  type SugerenciaDeRima,
} from '@rhymelab/contratos';
import type { ClavesDeRima } from '@rhymelab/motor';
import { validarCon } from '../almacen/validacion';
import {
  agruparSugerencias,
  parametrosDeRimas,
  type FiltrosDeRima,
  type GruposDeSugerencias,
} from '../logica/sugerencias';
import { ErrorDeApi, pedir } from './cliente';
import { mensajeDeError } from './mensajes';

export type EstadoDeConsulta =
  | { readonly fase: 'inicio' }
  | { readonly fase: 'buscando' }
  | { readonly fase: 'lista'; readonly grupos: GruposDeSugerencias }
  | { readonly fase: 'sinSesion' }
  | { readonly fase: 'error'; readonly motivo: string };

/** Milisegundos: probar varios filtros seguidos hace una sola consulta. */
const ESPERA = 300;

const comoRespuesta = validarCon(esquemaRespuestaDeRimas);

async function consultar(
  parametros: ParametrosDeRimas,
  senal: AbortSignal,
): Promise<readonly SugerenciaDeRima[]> {
  const consulta = new URLSearchParams(Object.entries(parametros));
  const leida = comoRespuesta(await pedir(`/api/rimas?${consulta.toString()}`, { senal }));
  if (!leida.valido) {
    throw new ErrorDeApi(502, 'error_interno', 'El servidor respondió algo inesperado.');
  }
  return leida.datos.sugerencias;
}

function comoEstado(error: unknown): EstadoDeConsulta {
  if (error instanceof ErrorDeApi && error.estado === 401) return { fase: 'sinSesion' };
  return { fase: 'error', motivo: mensajeDeError(error) };
}

/** Consulta las rimas de a una vez: la última pedida cancela a la anterior. */
export class ConsultaDeRimas {
  readonly #alCambiar: (estado: EstadoDeConsulta) => void;
  readonly #recibidas = new Map<string, readonly SugerenciaDeRima[]>();
  #enCurso: AbortController | null = null;
  #espera: ReturnType<typeof setTimeout> | undefined;

  constructor(alCambiar: (estado: EstadoDeConsulta) => void) {
    this.#alCambiar = alCambiar;
  }

  pedir(claves: ClavesDeRima, filtros: FiltrosDeRima): void {
    this.cancelar();
    void this.#consultar(claves, filtros);
  }

  pedirConEspera(claves: ClavesDeRima, filtros: FiltrosDeRima): void {
    clearTimeout(this.#espera);
    this.#espera = setTimeout(() => this.pedir(claves, filtros), ESPERA);
  }

  cancelar(): void {
    clearTimeout(this.#espera);
    this.#enCurso?.abort();
    this.#enCurso = null;
  }

  async #consultar(claves: ClavesDeRima, filtros: FiltrosDeRima): Promise<void> {
    const parametros = parametrosDeRimas(claves, filtros);
    const clave = JSON.stringify(parametros);
    const control = new AbortController();
    this.#enCurso = control;
    try {
      let sugerencias = this.#recibidas.get(clave);
      if (sugerencias === undefined) {
        this.#alCambiar({ fase: 'buscando' });
        sugerencias = await consultar(parametros, control.signal);
        this.#recibidas.set(clave, sugerencias);
      }
      if (control.signal.aborted) return;
      const grupos = agruparSugerencias(sugerencias, claves.claveConsonante);
      this.#alCambiar({ fase: 'lista', grupos });
    } catch (error) {
      if (!control.signal.aborted) this.#alCambiar(comoEstado(error));
    }
  }
}
