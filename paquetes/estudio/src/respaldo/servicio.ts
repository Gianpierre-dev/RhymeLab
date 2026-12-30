import type { Usuario } from '@rhymelab/contratos';
import type { Almacen } from '../almacen/tipos';
import { estadosDe } from './estados';
import { conSesion, crearRedDeArchivos } from './red-de-archivos';
import { Respaldador, type VistaDeRespaldo } from './respaldador';
import type { EstadosDeRespaldo } from './texto-de-estado';

interface Partes {
  readonly almacen: Almacen;
  readonly usuario: Usuario;
  /** Corre una petición con la sesión de esta cuenta comprobada. */
  readonly enSesion: <T>(tarea: () => Promise<T>) => Promise<T>;
  readonly mostrar: (estados: EstadosDeRespaldo | null) => void;
  readonly alSubir: () => void;
  readonly alBajar: () => void;
}

export interface ServicioDeRespaldo {
  /** Cambió algo aquí: puede haber un archivo nuevo que respaldar. */
  revisar(): void;
  /** Terminó una sincronización. */
  alSincronizar(): void;
  /** Vuelve a intentar también lo que se había dado por perdido. */
  reintentar(): void;
}

type Orden = 'revisar' | 'alSincronizar' | 'reintentar';
type Mensaje = { readonly orden: Orden } | { readonly vista: VistaDeRespaldo };

/** `decodeAudioData` cambia la frecuencia, no la duración. */
const FRECUENCIA = 44_100;

async function medirDuracion(archivo: Blob): Promise<number> {
  const lector = new OfflineAudioContext(1, 1, FRECUENCIA);
  return (await lector.decodeAudioData(await archivo.arrayBuffer())).duration;
}

function programar(espera: number, tarea: () => void): () => void {
  const id = setTimeout(tarea, espera);
  return () => clearTimeout(id);
}

const avisarFallo = (error: unknown) => console.warn('No se pudo revisar el respaldo.', error);

/** Corre la tarea en una sola pestaña a la vez; la siguiente espera a que esta se cierre. */
function serLaUnica(nombre: string, tarea: () => void): void {
  // Solo existe en contextos seguros.
  const bloqueos = navigator.locks as LockManager | undefined;
  if (bloqueos === undefined) {
    tarea();
    return;
  }
  bloqueos
    .request(nombre, () => {
      tarea();
      return new Promise<never>(() => undefined);
    })
    .catch(avisarFallo);
}

/**
 * Respalda y descarga en segundo plano. Con varias pestañas abiertas, una mueve los archivos y
 * las demás le pasan los pedidos y muestran cómo va.
 */
export function iniciarRespaldo(partes: Partes): ServicioDeRespaldo {
  const { almacen, usuario, enSesion, mostrar, alSubir, alBajar } = partes;
  const nombre = `rhymelab.respaldo.${usuario.id}`;
  const canal = new BroadcastChannel(nombre);
  const enviar = (mensaje: Mensaje) => canal.postMessage(mensaje);
  let respaldador: Respaldador | null = null;
  let vista: VistaDeRespaldo | null = null;

  let pintando = false;
  let otraVez = false;
  async function pintar(): Promise<void> {
    otraVez = true;
    if (pintando) return;
    pintando = true;
    try {
      while (otraVez) {
        otraVez = false;
        const archivos = await almacen.respaldo.listar();
        if (vista !== null) mostrar(estadosDe(archivos, vista.subidas, vista.bajadas));
      }
    } catch (error) {
      avisarFallo(error);
    } finally {
      pintando = false;
    }
  }

  function cumplir(orden: Orden): void {
    void pintar();
    if (respaldador === null) enviar({ orden });
    else if (orden === 'revisar') respaldador.revisar();
    else respaldador[orden]().catch(avisarFallo);
  }

  canal.onmessage = ({ data }: MessageEvent<Mensaje>) => {
    if ('orden' in data) {
      if (respaldador === null) return;
      cumplir(data.orden);
      enviar({ vista: respaldador.vista });
    } else if (respaldador === null) {
      vista = data.vista;
      void pintar();
    }
  };

  serLaUnica(nombre, () => {
    const propio = new Respaldador({
      respaldo: almacen.respaldo,
      red: conSesion(crearRedDeArchivos(), enSesion),
      ahora: () => Date.now(),
      medirDuracion,
      hayConexion: () => navigator.onLine,
      reloj: { programar },
      alSubir,
      alBajar,
      alCambiar: () => {
        ({ vista } = propio);
        enviar({ vista });
        void pintar();
      },
    });
    respaldador = propio;
    ({ vista } = propio);
    window.addEventListener('online', () => propio.reanudar());
    cumplir('reintentar');
  });
  if (respaldador === null) enviar({ orden: 'revisar' });

  return {
    revisar: () => cumplir('revisar'),
    alSincronizar: () => cumplir('alSincronizar'),
    reintentar: () => cumplir('reintentar'),
  };
}
