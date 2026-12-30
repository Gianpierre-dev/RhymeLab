const CABECERA = 44;
const BYTES_POR_MUESTRA = 2;
const AMPLITUD = 32_767;
const PCM = 1;

function escribirCabecera(
  vista: DataView,
  { canales, frecuencia, datos }: { canales: number; frecuencia: number; datos: number },
): void {
  const escribirTexto = (desde: number, texto: string) =>
    [...texto].forEach((letra, i) => vista.setUint8(desde + i, letra.charCodeAt(0)));
  const bloque = canales * BYTES_POR_MUESTRA;

  escribirTexto(0, 'RIFF');
  vista.setUint32(4, CABECERA - 8 + datos, true);
  escribirTexto(8, 'WAVE');
  escribirTexto(12, 'fmt ');
  vista.setUint32(16, 16, true);
  vista.setUint16(20, PCM, true);
  vista.setUint16(22, canales, true);
  vista.setUint32(24, frecuencia, true);
  vista.setUint32(28, frecuencia * bloque, true);
  vista.setUint16(32, bloque, true);
  vista.setUint16(34, BYTES_POR_MUESTRA * 8, true);
  escribirTexto(36, 'data');
  vista.setUint32(40, datos, true);
}

/** Archivo WAV de 16 bits sin comprimir. Lo que pasa de ±1 se queda en el tope. */
export function codificarWav(
  canales: readonly Float32Array[],
  frecuencia: number,
): Uint8Array<ArrayBuffer> {
  const [primero] = canales;
  if (primero === undefined) throw new RangeError('Hace falta al menos un canal.');
  if (canales.some(({ length }) => length !== primero.length)) {
    throw new RangeError('Los canales deben tener el mismo largo.');
  }

  const bloque = canales.length * BYTES_POR_MUESTRA;
  const datos = primero.length * bloque;
  const bytes = new Uint8Array(CABECERA + datos);
  const vista = new DataView(bytes.buffer);
  escribirCabecera(vista, { canales: canales.length, frecuencia, datos });
  canales.forEach((canal, orden) => {
    const inicio = CABECERA + orden * BYTES_POR_MUESTRA;
    for (let i = 0; i < canal.length; i += 1) {
      const muestra = Math.max(-1, Math.min(canal[i] ?? 0, 1));
      vista.setInt16(inicio + i * bloque, Math.round(muestra * AMPLITUD), true);
    }
  });
  return bytes;
}
