import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const BYTES = 32;

export function crearToken(): string {
  return randomBytes(BYTES).toString('base64url');
}

/** Lo único que se guarda del token. */
export function resumirToken(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

/** Compara sin que el tiempo revele cuánto coinciden. */
export function sonIguales(resumen: string, otro: string): boolean {
  const [a, b] = [Buffer.from(resumen), Buffer.from(otro)];
  return a.length === b.length && timingSafeEqual(a, b);
}
