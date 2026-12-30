import type { PicosDeOnda, RegionDeLoop } from '@rhymelab/ritmo';
import { aPixel, type LineaDeRejilla, type Ventana } from '../../logica/onda';

export interface EscenaDeOnda {
  readonly ventana: Ventana;
  readonly alto: number;
  readonly picos: PicosDeOnda;
  readonly lineas: readonly LineaDeRejilla[];
  readonly primerTiempo: number;
  readonly region: RegionDeLoop | null;
}

/** Franja superior con los números de compás. */
const ALTO_DE_REGLA = 18;
const SEPARACION_DE_NUMEROS = 32;

type Lapiz = CanvasRenderingContext2D;

function colorDe(lapiz: Lapiz, token: string): string {
  return getComputedStyle(lapiz.canvas).getPropertyValue(`--color-${token}`);
}

function dibujarRegion(lapiz: Lapiz, { ventana, alto, region }: EscenaDeOnda): void {
  if (region === null) return;
  const desde = aPixel(ventana, region.inicio);
  const hasta = aPixel(ventana, region.fin);
  lapiz.fillStyle = colorDe(lapiz, 'seleccion');
  lapiz.fillRect(desde, 0, hasta - desde, alto);
  lapiz.fillStyle = colorDe(lapiz, 'activo');
  lapiz.fillRect(desde, 0, hasta - desde, 3);
}

function dibujarRejilla(lapiz: Lapiz, { alto, lineas }: EscenaDeOnda): void {
  const colores = { compas: colorDe(lapiz, 'control'), pulso: colorDe(lapiz, 'borde') };
  lapiz.font = `11px ${getComputedStyle(lapiz.canvas).fontFamily}`;
  lapiz.textBaseline = 'middle';
  let ultimoNumero = -Infinity;
  for (const { x, tipo, compas } of lineas) {
    lapiz.fillStyle = colores[tipo];
    const desde = tipo === 'compas' ? 4 : ALTO_DE_REGLA;
    lapiz.fillRect(Math.round(x), desde, 1, alto - desde);
    if (tipo !== 'compas' || x - ultimoNumero < SEPARACION_DE_NUMEROS) continue;
    lapiz.fillStyle = colorDe(lapiz, 'tenue');
    lapiz.fillText(`${compas + 1}`, x + 4, ALTO_DE_REGLA / 2 + 2);
    ultimoNumero = x;
  }
}

function dibujarPicos(lapiz: Lapiz, { ventana, alto, picos }: EscenaDeOnda): void {
  const { minimos, maximos } = picos;
  const anchoDeColumna = ventana.ancho / maximos.length;
  const mitad = (alto - ALTO_DE_REGLA) / 2;
  const centro = ALTO_DE_REGLA + mitad;
  lapiz.fillStyle = colorDe(lapiz, 'tenue');
  maximos.forEach((maximo, columna) => {
    const arriba = centro - Math.min(1, maximo) * mitad;
    const abajo = centro - Math.max(-1, minimos[columna] ?? 0) * mitad;
    lapiz.fillRect(columna * anchoDeColumna, arriba, anchoDeColumna, Math.max(1, abajo - arriba));
  });
}

/** Bandera sobre el primer golpe. */
function dibujarPrimerTiempo(lapiz: Lapiz, { ventana, alto, primerTiempo }: EscenaDeOnda): void {
  const x = Math.round(aPixel(ventana, primerTiempo));
  lapiz.fillStyle = colorDe(lapiz, 'texto');
  lapiz.fillRect(x, 0, 2, alto);
  lapiz.beginPath();
  lapiz.moveTo(x, 0);
  lapiz.lineTo(x + 9, 0);
  lapiz.lineTo(x, 9);
  lapiz.fill();
}

export function dibujarOnda(canvas: HTMLCanvasElement, escena: EscenaDeOnda, escala: number): void {
  const lapiz = canvas.getContext('2d');
  if (lapiz === null) return;
  canvas.width = Math.round(escena.ventana.ancho * escala);
  canvas.height = Math.round(escena.alto * escala);
  lapiz.scale(escala, escala);
  dibujarRegion(lapiz, escena);
  dibujarPicos(lapiz, escena);
  dibujarRejilla(lapiz, escena);
  dibujarPrimerTiempo(lapiz, escena);
}
