/** Dónde está el archivo de una pista o de una toma, para mostrarlo. */
export type EstadoDeRespaldo =
  /** `motivo`: por qué no se respaldará. */
  | { readonly fase: 'soloAqui'; readonly motivo?: string }
  | { readonly fase: 'subiendo' }
  | { readonly fase: 'respaldada' }
  | { readonly fase: 'descargando' }
  | { readonly fase: 'fallo'; readonly motivo: string };

/** Por identificador de pista o de toma. */
export type EstadosDeRespaldo = ReadonlyMap<string, EstadoDeRespaldo>;

export function textoDeRespaldo(estado: EstadoDeRespaldo): string {
  switch (estado.fase) {
    case 'soloAqui':
      return ['Solo en este dispositivo', estado.motivo].filter(Boolean).join('. ');
    case 'subiendo':
      return 'Subiendo';
    case 'respaldada':
      return 'Respaldada';
    case 'descargando':
      return 'Descargando';
    case 'fallo':
      return estado.motivo;
  }
}
