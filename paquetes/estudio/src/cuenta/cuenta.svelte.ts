import type { Usuario } from '@rhymelab/contratos';
import type { Deposito } from '../almacen/rescate';
import type { ResumenDePendientes } from '../almacen/tipos';
import type { CopiaLocal } from '../copia-local.svelte';
import type { EstadosDeRespaldo } from '../respaldo/texto-de-estado';
import type { EstadoDeCiclo } from '../sincronizacion/programador';
import { guardarCuenta, leerCuenta, type PorTrasladar } from './cuenta-guardada';

export type EstadoDeLaCuenta = EstadoDeCiclo | { readonly fase: 'sinCuenta' };

/** Lo que hace el cliente de sincronización, que se carga aparte. */
export interface ServicioDeSincronizacion {
  /** Vuelve a intentar también lo que el servidor había rechazado. */
  sincronizarYa(): void;
  /** Guarda, sube y baja todo ahora. Se cumple al terminar y falla si no se pudo. */
  ponerAlDia(): Promise<void>;
}

/** Quién usa la app y cómo va su sincronización. La app funciona igual sin cuenta. */
export class Cuenta {
  /** De esta sesión de la página: cambiarlo exige recargar. */
  readonly usuario: Usuario | null;
  estado = $state.raw<EstadoDeLaCuenta>({ fase: 'sinCuenta' });
  resumen = $state.raw<ResumenDePendientes>({ pendientes: 0, detenidos: 0 });
  /** Dónde está el archivo de cada pista y toma. `null` sin cuenta o si el servidor no los guarda. */
  respaldo = $state.raw<EstadosDeRespaldo | null>(null);
  /** Ya terminó una sincronización: lo que se ve es todo lo que hay en la cuenta. */
  estaAlDia = $state(false);
  dialogoAbierto = $state(false);

  /** Hay cuenta y el servidor no dijo que su sesión terminó. */
  readonly tieneSesion = $derived(
    this.estado.fase !== 'sinCuenta' && this.estado.fase !== 'sinSesion',
  );

  readonly #deposito: Deposito | null;
  #servicio: ServicioDeSincronizacion | null = null;

  constructor(deposito: Deposito | null) {
    this.#deposito = deposito;
    this.usuario = leerCuenta(deposito);
    if (this.usuario !== null) this.estado = { fase: 'sincronizando' };
  }

  /** Empieza a sincronizar, si hay cuenta, cuando la copia local está lista. */
  async iniciar(copia: CopiaLocal): Promise<void> {
    await copia.iniciada;
    const { usuario } = this;
    const { almacen } = copia;
    if (usuario === null || almacen === null) return;
    if (copia.faltaTrasladar) {
      // Podría haber aquí algo copiado a medias: no debe subir.
      this.estado = {
        fase: 'error',
        motivo: 'Tus letras no terminaron de pasar a la cuenta. Recarga la página.',
      };
      return;
    }
    try {
      const { iniciarSincronizacion } = await import('../sincronizacion/servicio');
      this.#servicio = iniciarSincronizacion({ copia, almacen, cuenta: this, usuario });
    } catch (error) {
      console.error('No se pudo cargar la sincronización.', error);
      this.estado = { fase: 'error', motivo: 'No se pudo cargar. Recarga la página.' };
    }
  }

  sincronizarYa(): void {
    this.#servicio?.sincronizarYa();
  }

  async ponerAlDia(): Promise<void> {
    if (this.#servicio === null) throw new Error('La sincronización todavía no está lista.');
    await this.#servicio.ponerAlDia();
  }

  /** Vale desde la próxima carga de la página. Falla si el navegador no deja guardarlo. */
  recordar(usuario: Usuario | null, porTrasladar?: PorTrasladar): void {
    guardarCuenta(this.#deposito, usuario, porTrasladar);
  }

  /** Otra pestaña ingresó o salió: esta sigue mostrando los datos de antes. */
  alCambiarElDeposito(): void {
    if (leerCuenta(this.#deposito)?.id !== this.usuario?.id) location.reload();
  }
}
