import type { ArchivoGuardado, RespaldoLocal } from '../almacen/tipos';
import { bajar, porBajar } from './bajada';
import { ColaDeArchivos, type Reloj } from './cola-de-archivos';
import { claveDe, type VistaDeCola } from './estados';
import { clasificarFalla } from './fallas';
import type { RedDeArchivos } from './red-de-archivos';
import { porSubir, Subidor } from './subida';

/** Cómo van las dos colas; se puede pasar a otra pestaña. */
export interface VistaDeRespaldo {
  readonly subidas: VistaDeCola;
  readonly bajadas: VistaDeCola;
}

export interface PartesDelRespaldo {
  readonly respaldo: RespaldoLocal;
  readonly red: RedDeArchivos;
  /** Milisegundos desde 1970. */
  readonly ahora: () => number;
  readonly medirDuracion: (archivo: Blob) => Promise<number>;
  readonly hayConexion: () => boolean;
  readonly reloj: Reloj;
  /** Un archivo llegó a la nube: su registro ya se puede enviar. */
  readonly alSubir: () => void;
  /** Hay un archivo nuevo en este dispositivo. */
  readonly alBajar: () => void;
  readonly alCambiar: () => void;
}

const verCola = ({ enCurso, parada, descartados }: VistaDeCola): VistaDeCola => ({
  enCurso,
  parada,
  descartados,
});

/** Lleva los archivos en los dos sentidos. Una subida que espera no frena las descargas. */
export class Respaldador {
  readonly #partes: PartesDelRespaldo;
  readonly #subidas: ColaDeArchivos<ArchivoGuardado>;
  readonly #bajadas: ColaDeArchivos<ArchivoGuardado>;
  /** Archivos en la nube tras la última sincronización. */
  #enLaNube = 0;

  constructor(partes: PartesDelRespaldo) {
    this.#partes = partes;
    const subidor = new Subidor(partes);
    this.#subidas = this.#crearCola(porSubir, async (archivo) => {
      await subidor.subir(archivo);
      partes.alSubir();
    });
    this.#bajadas = this.#crearCola(porBajar, async (archivo) => {
      await bajar(archivo, partes);
      partes.alBajar();
    });
  }

  #crearCola(
    elegir: (archivos: readonly ArchivoGuardado[]) => ArchivoGuardado[],
    mover: (archivo: ArchivoGuardado) => Promise<void>,
  ): ColaDeArchivos<ArchivoGuardado> {
    const { respaldo, alCambiar, hayConexion, reloj } = this.#partes;
    return new ColaDeArchivos<ArchivoGuardado>({
      pendientes: async () => elegir(await respaldo.listar()),
      claveDe,
      mover,
      clasificar: clasificarFalla,
      alCambiar,
      hayConexion,
      reloj,
    });
  }

  get vista(): VistaDeRespaldo {
    return { subidas: verCola(this.#subidas), bajadas: verCola(this.#bajadas) };
  }

  /** Puede haber algo nuevo que mover. */
  revisar(): void {
    this.#subidas.revisar();
    this.#bajadas.revisar();
  }

  /** Volvió la conexión. */
  reanudar(): void {
    this.#subidas.reanudar();
    this.#bajadas.reanudar();
  }

  /** Lo pidió el usuario: también se intenta lo que se había dado por perdido. */
  async reintentar(): Promise<void> {
    await this.#partes.respaldo.limpiar();
    this.reanudar();
  }

  /** Lo borrado ya salió de la nube, así que puede haber espacio de nuevo. */
  async alSincronizar(): Promise<void> {
    const archivos = await this.#partes.respaldo.listar();
    const antes = this.#enLaNube;
    this.#enLaNube = archivos.filter(({ archivoId }) => archivoId !== null).length;
    if (this.#subidas.parada === 'sinEspacio' && this.#enLaNube < antes) this.#subidas.reanudar();
    this.revisar();
  }
}
