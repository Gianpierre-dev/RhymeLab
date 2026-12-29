import { leerCmudict } from './cmudict';
import type { EntradaGenerada } from './codificacion';
import { filtrarFormasDelEspanol, leerAfijos } from './lexico-espanol';
import { silabearIngles } from './silabas-ingles';

export interface FuentesDeTexto {
  readonly cmudict: string;
  readonly palabrasDelEspanol: string;
  readonly afijosDelEspanol: string;
}

export interface DiccionarioGenerado {
  readonly entradas: readonly EntradaGenerada[];
  /** Palabras cuya escritura no se pudo repartir entre sus sílabas. */
  readonly descartadas: readonly string[];
  readonly omitidas: number;
}

/** Adapta, reparte en sílabas y clasifica cada palabra de CMU. */
export function construirDiccionario(fuentes: FuentesDeTexto): DiccionarioGenerado {
  const { palabras, omitidas } = leerCmudict(fuentes.cmudict);
  const formasDelEspanol = filtrarFormasDelEspanol(
    new Set(palabras.map(({ palabra }) => palabra)),
    fuentes.palabrasDelEspanol,
    leerAfijos(fuentes.afijosDelEspanol),
  );

  const entradas: EntradaGenerada[] = [];
  const descartadas: string[] = [];
  for (const { palabra, fonemas } of palabras) {
    const silabas = silabearIngles(palabra, fonemas);
    if (silabas === null) {
      descartadas.push(palabra);
      continue;
    }
    const clase = formasDelEspanol.has(palabra) ? 'ambigua' : 'soloInglesa';
    entradas.push({ palabra, clase, silabas });
  }

  return { entradas, descartadas, omitidas };
}
