import { isIP } from 'node:net';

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

/**
 * Clave para contar intentos por origen. Una conexión IPv6 dispone de una red
 * /64 completa, así que se cuenta la red y no cada dirección.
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
  const red = [...inicio, ...ceros, ...fin].slice(0, GRUPOS_DE_RED);
  return `${red.map((grupo) => grupo.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
