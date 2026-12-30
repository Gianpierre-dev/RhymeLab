const DEL_NAVEGADOR: Readonly<Record<string, string>> = {
  QuotaExceededError: 'No queda espacio en este navegador.',
  // La conexión se cierra cuando otra pestaña abre una versión más nueva de la base.
  InvalidStateError: 'RhymeLab se actualizó en otra pestaña. Recarga esta página.',
};

/** Algo que falló en este navegador. Su mensaje ya está escrito para el usuario. */
export class FallaLocal extends Error {}

/** Se quiso cambiar algo que no está. */
export class RegistroAusente extends FallaLocal {
  constructor() {
    super('Ya no existe: se borró en otra pestaña o en otro dispositivo.');
  }
}

/** Qué decirle al usuario. Los errores propios ya vienen escritos para él. */
export function motivoDe(error: unknown): string {
  if (error instanceof Error && !(error instanceof DOMException)) return error.message;
  const nombre = error instanceof DOMException ? error.name : '';
  return DEL_NAVEGADOR[nombre] ?? 'El navegador rechazó la operación.';
}
