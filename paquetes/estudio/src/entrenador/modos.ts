import type { ModoDeEntrenamiento } from '../almacen/tipos';

export const NOMBRES_DE_MODO: Readonly<Record<ModoDeEntrenamiento, string>> = {
  palabras: 'Palabras aleatorias',
  conceptos: 'Conceptos/Temáticas',
  terminaciones: 'Terminaciones',
  situaciones: 'Objetos/Situaciones',
};
