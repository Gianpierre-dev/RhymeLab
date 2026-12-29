/** Cuántos tokens `--color-grupo-N` define el tema. */
export const COLORES_DE_GRUPO = 12;

const LINEAS = ['abajo', 'ambas', 'arriba'] as const;

export interface AspectoDeGrupo {
  /** Número del token de color, desde 1. */
  readonly color: number;
  /** Dónde va el trazo; cambia cada vez que la paleta se agota. */
  readonly linea: (typeof LINEAS)[number];
}

/** Aspecto de un grupo de rima. Depende solo de su `idGrupo`, que empieza en 1. */
export function aspectoDeGrupo(idGrupo: number): AspectoDeGrupo {
  const indice = idGrupo - 1;
  const vuelta = Math.floor(indice / COLORES_DE_GRUPO);
  return {
    color: (indice % COLORES_DE_GRUPO) + 1,
    linea: LINEAS[vuelta % LINEAS.length] ?? 'abajo',
  };
}
