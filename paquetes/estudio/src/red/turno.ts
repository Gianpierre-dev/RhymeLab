const BLOQUEO = 'rhymelab.sincronizacion';
/** Milisegundos que se espera a otra pestaña. */
const ESPERA_MAXIMA = 30_000;

/**
 * Sincronizar, ingresar y salir van de a uno entre todas las pestañas: un ciclo a medias no
 * debe terminar con la sesión de otra cuenta.
 */
export async function conTurno<T>(tarea: () => Promise<T>): Promise<T> {
  // Solo existe en contextos seguros.
  const bloqueos = navigator.locks as LockManager | undefined;
  if (bloqueos === undefined) return tarea();
  return bloqueos.request(BLOQUEO, { signal: AbortSignal.timeout(ESPERA_MAXIMA) }, tarea);
}
