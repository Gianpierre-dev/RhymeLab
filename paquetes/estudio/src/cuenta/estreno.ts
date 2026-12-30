import type { DatosDeLetra, DatosDeLibreta } from '@rhymelab/contratos';
import { contenidoDeLetra } from '../logica/conversion';
import { SIN_CORRECCIONES } from '../logica/correcciones';
import { LETRA_DE_EJEMPLO } from '../logica/letra-de-ejemplo';

/* Lo que crea la app la primera vez, para no abrir vacía. */

export const LIBRETA_DE_ESTRENO: DatosDeLibreta = { nombre: 'Mi libreta', pronunciaciones: [] };

export function letraDeEstreno(libretaId: string): DatosDeLetra {
  return {
    libretaId,
    titulo: 'Letra de ejemplo',
    copiaDe: null,
    ...contenidoDeLetra(LETRA_DE_EJEMPLO, SIN_CORRECCIONES),
  };
}
