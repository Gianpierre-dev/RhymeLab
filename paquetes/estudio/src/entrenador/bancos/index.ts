import type { ModoDeEntrenamiento } from '../../almacen/tipos';
import { CONCEPTOS } from './conceptos';
import { PALABRAS } from './palabras';
import { SITUACIONES } from './situaciones';
import { TERMINACIONES } from './terminaciones';

export const BANCOS: Readonly<Record<ModoDeEntrenamiento, readonly string[]>> = {
  palabras: PALABRAS,
  conceptos: CONCEPTOS,
  terminaciones: TERMINACIONES,
  situaciones: SITUACIONES,
};
