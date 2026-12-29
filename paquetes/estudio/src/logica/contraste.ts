const HEXADECIMAL = /^#[0-9a-f]{6}$/i;

type Canales = readonly [rojo: number, verde: number, azul: number];

/** Canales de un color `#rrggbb`, de 0 a 255. */
function leerCanales(color: string): Canales {
  if (!HEXADECIMAL.test(color)) throw new Error(`«${color}» no es un color #rrggbb`);
  const canal = (desde: number) => Number.parseInt(color.slice(desde, desde + 2), 16);
  return [canal(1), canal(3), canal(5)];
}

/** Luminancia relativa según WCAG 2. */
function luminancia(color: string): number {
  const [rojo, verde, azul] = leerCanales(color).map((canal) => {
    const valor = canal / 255;
    return valor <= 0.04045 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * rojo + 0.7152 * verde + 0.0722 * azul;
}

/** Contraste entre dos colores según WCAG 2, de 1 a 21. */
export function contraste(uno: string, otro: string): number {
  const luces = [luminancia(uno), luminancia(otro)];
  return (Math.max(...luces) + 0.05) / (Math.min(...luces) + 0.05);
}

/** Color que se ve al pintar `color` con cierta opacidad (de 0 a 1) sobre `base`. */
export function mezclar(color: string, base: string, opacidad: number): string {
  const fondo = leerCanales(base);
  const canales = leerCanales(color).map((canal, indice) =>
    Math.round(canal * opacidad + (fondo[indice] ?? 0) * (1 - opacidad)),
  );
  return `#${canales.map((canal) => canal.toString(16).padStart(2, '0')).join('')}`;
}
