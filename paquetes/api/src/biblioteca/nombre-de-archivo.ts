import type { TipoDeArchivo } from '@rhymelab/contratos';

const LARGO_MAXIMO = 120;
const NOMBRE_VACIO = 'audio';

const EXTENSIONES: Record<TipoDeArchivo, string> = {
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
};

/** Control, marcas invisibles que cambian el sentido del texto y sustitutos sueltos. */
const INVISIBLES = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Surrogate}]/gu;
const NO_ADMITIDOS = /[<>:"|?*]/g;

/**
 * Nombre con que se descargará un archivo: solo el último tramo de la ruta, sin
 * caracteres que engañen o que un sistema no admita, y con la extensión de su tipo.
 */
export function sanearNombre(nombre: string, tipo: TipoDeArchivo): string {
  const extension = EXTENSIONES[tipo];
  const ultimo = nombre.split(/[/\\]/).at(-1) ?? '';
  const limpio = ultimo
    .normalize('NFC')
    .replace(INVISIBLES, '')
    .replace(NO_ADMITIDOS, '_')
    .replace(/^[\s.]+|\s+$/g, '');

  const tieneExtension = limpio.toLowerCase().endsWith(extension);
  const base = tieneExtension ? limpio.slice(0, -extension.length) : limpio;
  const final = tieneExtension ? limpio.slice(-extension.length) : extension;
  // Se corta por caracteres completos, para no partir un emoji.
  const corta = [...base].slice(0, LARGO_MAXIMO - extension.length).join('');
  return `${corta === '' ? NOMBRE_VACIO : corta}${final}`;
}

/**
 * `attachment` impide que el navegador abra el archivo como página. Lleva el nombre dos
 * veces (RFC 6266): uno simple para programas antiguos y el completo, codificado.
 */
export function disposicionDeDescarga(nombre: string): string {
  const simple = nombre.replace(/[^\w .()'-]/g, '_');
  const completo = encodeURIComponent(nombre).replace(
    /['()*!]/g,
    (signo) => `%${signo.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${simple}"; filename*=UTF-8''${completo}`;
}
