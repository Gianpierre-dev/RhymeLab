import type { SilabaPronunciada } from '@rhymelab/motor';

/** Escribe las sílabas como `free='fri style='stail`. */
export function describirSilabas(
  palabra: string,
  silabas: readonly SilabaPronunciada[] | null | undefined,
): string {
  if (silabas == null) return 'sin sílabas';
  let desde = 0;
  return silabas
    .map(({ letras, tonica, fonemas }) => {
      const fragmento = palabra.slice(desde, desde + letras);
      desde += letras;
      return `${fragmento}=${tonica ? "'" : ''}${fonemas}`;
    })
    .join(' ');
}
