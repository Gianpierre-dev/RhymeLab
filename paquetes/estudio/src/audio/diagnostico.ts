import type { Trozo } from '../logica/trozos';

/**
 * Registro para medir la deriva del loop en el navegador. Solo existe en desarrollo y con
 * `?diagnostico` en la dirección; el build de producción lo elimina.
 */
interface DiagnosticoDeRitmo {
  readonly trozos: (Trozo & { readonly programadoEn: number })[];
  /** El reproductor, para consultarlo desde la consola. */
  reproductor?: unknown;
}

declare global {
  var diagnosticoDeRitmo: DiagnosticoDeRitmo | undefined;
}

const activo =
  import.meta.env.DEV && new URLSearchParams(globalThis.location?.search).has('diagnostico');

if (activo) globalThis.diagnosticoDeRitmo = { trozos: [] };

export function anotarTrozo(trozo: Trozo, programadoEn: number): void {
  globalThis.diagnosticoDeRitmo?.trozos.push({ ...trozo, programadoEn });
}

export function exponerReproductor(reproductor: unknown): void {
  if (globalThis.diagnosticoDeRitmo) globalThis.diagnosticoDeRitmo.reproductor = reproductor;
}
