import { DrizzleQueryError } from 'drizzle-orm';

/**
 * Registra un fallo inesperado. Los errores de consulta de Drizzle incluyen los
 * parámetros, que pueden ser letras o resúmenes de contraseñas: se omiten.
 */
export function registrarFallo(error: unknown, peticion: string): void {
  if (error instanceof DrizzleQueryError) {
    const causa = error.cause instanceof Error ? error.cause.message : 'desconocida';
    console.error(`[${peticion}] Falló una consulta: ${causa}\n${error.query}`);
    return;
  }
  console.error(`[${peticion}]`, error);
}
