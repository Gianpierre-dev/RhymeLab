import type { EnlaceCompartido } from '@rhymelab/contratos';

/**
 * Con su extensión: el servidor responde la app a cualquier ruta sin ella. El token va en el
 * fragmento, que el navegador nunca envía: no queda en registros ni en la cabecera `Referer`.
 */
const PAGINA = '/compartida.html';
/** Base64 para URL; el del servidor tiene 43 caracteres. */
const TOKEN = /^[\w-]{20,200}$/;
const DIA = 24 * 60 * 60_000;

export type SituacionDeEnlace = 'activo' | 'vencido' | 'revocado';

/** Lo que la página pública deja en su entrada del historial del navegador. */
export interface EntradaConToken {
  readonly token: string;
}

export function urlDeEnlace(origen: string, token: string): string {
  return `${origen}${PAGINA}#${token}`;
}

const comoToken = (valor: unknown) =>
  typeof valor === 'string' && TOKEN.exec(valor)?.[0] === valor ? valor : null;

/** Token del fragmento o, si ya se quitó de la dirección, el recordado en la entrada. */
export function recogerToken(fragmento: string, entrada: unknown): string | null {
  if (fragmento.length > 1) return comoToken(fragmento.slice(1));
  if (typeof entrada !== 'object' || entrada === null) return null;
  return comoToken((entrada as Partial<EntradaConToken>).token);
}

export function situacionDeEnlace(
  { venceEn, revocadoEn }: EnlaceCompartido,
  ahora: number,
): SituacionDeEnlace {
  if (revocadoEn !== null) return 'revocado';
  return venceEn !== null && Date.parse(venceEn) <= ahora ? 'vencido' : 'activo';
}

/** Fecha ISO dentro de esos días; `null` si no vence. */
export function vencimientoEn(dias: number | null, ahora: number): string | null {
  return dias === null ? null : new Date(ahora + dias * DIA).toISOString();
}
