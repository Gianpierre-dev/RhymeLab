import * as v from 'valibot';

/** Cada usuario tiene un solo registro de ajustes, con este identificador en todos sus dispositivos. */
export const ID_DE_AJUSTES = '00000000-0000-4000-8000-000000000001';

export const PERFILES_FONETICOS = ['latino', 'castellano', 'caribeno'] as const;
export const TOLERANCIAS = ['estricta', 'flexible'] as const;
const ALCANCE_MAXIMO = 1_000;

export const esquemaDatosDeAjuste = v.strictObject({
  perfil: v.picklist(PERFILES_FONETICOS, 'El perfil fonético no existe.'),
  tolerancia: v.picklist(TOLERANCIAS, 'La tolerancia no existe.'),
  alcanceVersos: v.union(
    [
      v.literal('todo'),
      v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(ALCANCE_MAXIMO)),
    ],
    `El alcance debe ser «todo» o un número de 1 a ${ALCANCE_MAXIMO}.`,
  ),
});

export type DatosDeAjuste = v.InferOutput<typeof esquemaDatosDeAjuste>;
