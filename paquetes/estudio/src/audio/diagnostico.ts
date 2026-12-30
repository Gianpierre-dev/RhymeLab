import type { CambioDeEstimulo } from '../entrenador/cambios';
import type { Trozo } from '../logica/trozos';

/**
 * Registro para medir en el navegador la deriva del loop y los cambios de estímulo. Solo existe
 * en desarrollo y con `?diagnostico` en la dirección; el build de producción lo elimina.
 */
interface DiagnosticoDeRitmo {
  readonly trozos: (Trozo & { readonly programadoEn: number })[];
  /** `mostradoEn` es el instante del reloj de audio en que la pantalla lo recogió. */
  readonly cambios: (CambioDeEstimulo & {
    readonly estimulo: string;
    readonly mostradoEn: number;
  })[];
  /** El reproductor, para consultarlo desde la consola. */
  reproductor?: unknown;
}

declare global {
  var diagnosticoDeRitmo: DiagnosticoDeRitmo | undefined;
}

const activo =
  import.meta.env.DEV && new URLSearchParams(globalThis.location?.search).has('diagnostico');

if (activo) globalThis.diagnosticoDeRitmo = { trozos: [], cambios: [] };

export function anotarTrozo(trozo: Trozo, programadoEn: number): void {
  globalThis.diagnosticoDeRitmo?.trozos.push({ ...trozo, programadoEn });
}

export function anotarCambio(
  cambio: CambioDeEstimulo,
  estimulo: string,
  mostradoEn: number,
): void {
  globalThis.diagnosticoDeRitmo?.cambios.push({ ...cambio, estimulo, mostradoEn });
}

export function exponerReproductor(reproductor: unknown): void {
  if (globalThis.diagnosticoDeRitmo) globalThis.diagnosticoDeRitmo.reproductor = reproductor;
}
