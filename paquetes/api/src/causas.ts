/** Corta las cadenas circulares o absurdamente largas. */
const CAUSAS_MAXIMAS = 8;

/** Un error seguido de sus causas, de la más externa a la original. */
export function cadenaDeCausas(error: unknown): unknown[] {
  const cadena: unknown[] = [];
  let actual = error;
  while (actual !== undefined && !cadena.includes(actual) && cadena.length < CAUSAS_MAXIMAS) {
    cadena.push(actual);
    actual = actual instanceof Error ? actual.cause : undefined;
  }
  return cadena;
}

/** Código de Postgres o del sistema, si el error lo trae. */
export function codigoDe(error: unknown): string {
  if (!(error instanceof Error) || !('code' in error)) return '';
  return typeof error.code === 'string' ? error.code : '';
}
