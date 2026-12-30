const DEL_NAVEGADOR: Readonly<Record<string, string>> = {
  QuotaExceededError: 'No queda espacio en este navegador.',
  // La conexión se cierra cuando otra pestaña abre una versión más nueva de la base.
  InvalidStateError: 'RhymeLab se actualizó en otra pestaña. Recarga esta página.',
};

/** Qué decirle al usuario. Los errores propios ya vienen escritos para él. */
export function motivoDe(error: unknown): string {
  if (error instanceof Error && !(error instanceof DOMException)) return error.message;
  const nombre = error instanceof DOMException ? error.name : '';
  return DEL_NAVEGADOR[nombre] ?? 'El navegador rechazó la operación.';
}
