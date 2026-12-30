import { isIP } from 'node:net';
import type { Context } from 'hono';
import type { EntornoDeApp } from '../http/entorno';

/** La dirección que agregó el proxy de confianza, o la de la conexión si no es una IP. */
export function ipDelCliente(
  cabecera: string | undefined,
  ipConexion: string | undefined,
): string | undefined {
  const ultima = cabecera?.split(',').at(-1)?.trim() ?? '';
  return isIP(ultima) === 0 ? ipConexion : ultima;
}

const IPV4_EN_IPV6 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;
const GRUPOS_IPV6 = 8;
const GRUPOS_DE_RED = 4;
/** De los cuatro grupos (/64), el último aporta solo sus 8 bits altos: /56. */
const MASCARA_DEL_ULTIMO_GRUPO = 0xff00;

/**
 * Clave para contar intentos por origen. Un cliente IPv6 suele disponer de una
 * red /56 completa, así que se cuenta la red y no cada dirección.
 */
export function claveDeIp(ip: string | undefined): string {
  if (ip === undefined || ip === '') return 'desconocida';
  const ipv4 = IPV4_EN_IPV6.exec(ip)?.[1];
  if (ipv4 !== undefined) return ipv4;
  if (!ip.includes(':')) return ip;

  const [izquierda = '', derecha] = ip.toLowerCase().split('::');
  const inicio = izquierda === '' ? [] : izquierda.split(':');
  const fin = derecha === undefined || derecha === '' ? [] : derecha.split(':');
  const ceros = Array<string>(Math.max(0, GRUPOS_IPV6 - inicio.length - fin.length)).fill('0');
  const red = [...inicio, ...ceros, ...fin]
    .slice(0, GRUPOS_DE_RED)
    .map((grupo) => Number.parseInt(grupo, 16));
  red.push((red.pop() ?? 0) & MASCARA_DEL_ULTIMO_GRUPO);
  return `${red.map((grupo) => grupo.toString(16)).join(':')}::/56`;
}

/** Clave de quien hace la petición. `cabeceraIp` es la que escribe el proxy de confianza. */
export function origenDeLaPeticion(c: Context<EntornoDeApp>, cabeceraIp: string): string {
  const cabecera = cabeceraIp === '' ? undefined : c.req.header(cabeceraIp);
  return claveDeIp(ipDelCliente(cabecera, c.env.ipConexion));
}
