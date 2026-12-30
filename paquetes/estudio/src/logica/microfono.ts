const MOTIVOS: Readonly<Record<string, string>> = {
  NotAllowedError:
    'El navegador no tiene permiso para usar el micrófono. Actívalo en el ícono junto a la dirección de la página y vuelve a grabar.',
  NotFoundError: 'No se encontró ningún micrófono. Conecta uno y vuelve a grabar.',
  NotReadableError:
    'El micrófono no responde. Puede estar en uso por otro programa: ciérralo y vuelve a grabar.',
  SecurityError:
    'El navegador solo permite grabar en una dirección segura. Abre RhymeLab con https y vuelve a grabar.',
};

/** Qué pasó con el micrófono y qué hacer. */
export function motivoDelMicrofono(error: unknown): string {
  const nombre = error instanceof DOMException ? error.name : '';
  return (
    MOTIVOS[nombre] ??
    'No se pudo usar el micrófono. Revisa que esté conectado y vuelve a intentarlo.'
  );
}
