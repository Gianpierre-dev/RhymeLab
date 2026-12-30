import {
  esquemaRespuestaDeConfirmacion,
  esquemaRespuestaDeDescarga,
  esquemaRespuestaDeSubida,
  type NuevaSubida,
  type RespuestaDeConfirmacion,
  type RespuestaDeDescarga,
  type RespuestaDeSubida,
} from '@rhymelab/contratos';
import { FallaDeConexion, pedirDatos } from '../red/cliente';

/** El almacenamiento contestó con un error. No lleva la dirección: es un permiso. */
export class ErrorDeAlmacenamiento extends Error {
  override readonly name = 'ErrorDeAlmacenamiento';

  constructor(readonly estado: number) {
    super(`El almacenamiento respondió ${estado}.`);
  }
}

export interface Descarga {
  readonly bytes: Blob;
  /** El que informó el almacenamiento. */
  readonly tipo: string;
}

/** Habla con la API y con el almacenamiento. */
export interface RedDeArchivos {
  pedirSubida(nueva: NuevaSubida): Promise<RespuestaDeSubida>;
  enviar(subida: Pick<RespuestaDeSubida, 'url' | 'cabeceras'>, archivo: Blob): Promise<void>;
  confirmar(archivoId: string): Promise<RespuestaDeConfirmacion>;
  pedirDescarga(archivoId: string): Promise<RespuestaDeDescarga>;
  traer(descarga: Pick<RespuestaDeDescarga, 'url' | 'bytes'>): Promise<Descarga>;
}

/** Pide a la API solo con la sesión de esta cuenta; al almacenamiento no le hace falta. */
export function conSesion(
  red: RedDeArchivos,
  enSesion: <T>(tarea: () => Promise<T>) => Promise<T>,
): RedDeArchivos {
  return {
    ...red,
    pedirSubida: (nueva) => enSesion(() => red.pedirSubida(nueva)),
    confirmar: (archivoId) => enSesion(() => red.confirmar(archivoId)),
    pedirDescarga: (archivoId) => enSesion(() => red.pedirDescarga(archivoId)),
  };
}

const RUTA = '/api/biblioteca';
/** Milisegundos para lo que no depende del tamaño. */
const TIEMPO_BASE = 30_000;
/** Bytes por milisegundo de una conexión lenta, unos 400 kbit/s. */
const VELOCIDAD_MINIMA = 50;

const tiempoPara = (bytes: number) =>
  AbortSignal.timeout(TIEMPO_BASE + Math.ceil(bytes / VELOCIDAD_MINIMA));

export function crearRedDeArchivos(buscar: typeof fetch = fetch): RedDeArchivos {
  /** La dirección ya lleva el permiso: no viajan la cookie ni la página de origen. */
  async function hablar<T>(
    url: string,
    bytes: number,
    opciones: RequestInit,
    leer: (respuesta: Response) => Promise<T>,
  ): Promise<T> {
    try {
      const respuesta = await buscar(url, {
        ...opciones,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: tiempoPara(bytes),
      });
      if (!respuesta.ok) throw new ErrorDeAlmacenamiento(respuesta.status);
      return await leer(respuesta);
    } catch (error) {
      if (error instanceof ErrorDeAlmacenamiento) throw error;
      // Sin `cause`: algunos navegadores nombran la dirección en su mensaje.
      throw new FallaDeConexion('No se pudo hablar con el almacenamiento.');
    }
  }

  return {
    pedirSubida: (nueva) =>
      pedirDatos(esquemaRespuestaDeSubida, `${RUTA}/subidas`, { metodo: 'POST', cuerpo: nueva }),

    enviar: ({ url, cabeceras }, archivo) =>
      hablar(url, archivo.size, { method: 'PUT', headers: cabeceras, body: archivo }, () =>
        Promise.resolve(),
      ),

    confirmar: (archivoId) =>
      pedirDatos(esquemaRespuestaDeConfirmacion, `${RUTA}/subidas/${archivoId}/confirmacion`, {
        metodo: 'POST',
      }),

    pedirDescarga: (archivoId) =>
      pedirDatos(esquemaRespuestaDeDescarga, `${RUTA}/archivos/${archivoId}/descarga`),

    traer: ({ url, bytes }) =>
      hablar(url, bytes, {}, async (respuesta) => ({
        bytes: await respuesta.blob(),
        tipo: respuesta.headers.get('content-type') ?? '',
      })),
  };
}
