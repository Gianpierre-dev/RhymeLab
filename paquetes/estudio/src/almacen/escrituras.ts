import { ID_DE_AJUSTES, type DatosDeAjuste, type DatosDeLetra, type DatosDeLibreta } from '@rhymelab/contratos';
import { FallaLocal, RegistroAusente } from './motivo';
import type { Almacen, DatosDeSesion, RejillaDePista } from './tipos';

/** El texto y los rangos que dependen de él van siempre juntos. */
export type ContenidoDeLetra = Pick<DatosDeLetra, 'texto' | 'rimasManuales' | 'acentosForzados'>;

/** Lo que se guarda solo, sin que el usuario lo pida. Se puede convertir a JSON. */
export type Escritura =
  | { readonly recurso: 'letras'; readonly id: string; readonly contenido: ContenidoDeLetra }
  | {
      readonly recurso: 'libretas';
      readonly id: string;
      readonly pronunciaciones: DatosDeLibreta['pronunciaciones'];
    }
  | { readonly recurso: 'ajustes'; readonly id: typeof ID_DE_AJUSTES; readonly datos: DatosDeAjuste }
  | { readonly recurso: 'pistas'; readonly id: string; readonly rejilla: RejillaDePista }
  | { readonly recurso: 'sesiones'; readonly id: string; readonly datos: DatosDeSesion };

export function aplicarEscritura(almacen: Almacen, escritura: Escritura): Promise<void> {
  switch (escritura.recurso) {
    case 'letras':
      return almacen.letras.modificar(escritura.id, (datos) => ({ ...datos, ...escritura.contenido }));
    case 'libretas': {
      const { pronunciaciones } = escritura;
      return almacen.libretas.modificar(escritura.id, (datos) => ({ ...datos, pronunciaciones }));
    }
    case 'pistas':
      return almacen.pistas.modificar(escritura.id, (datos) => ({ ...datos, ...escritura.rejilla }));
    case 'ajustes':
      return almacen.ajustes.guardar(escritura.id, escritura.datos);
    case 'sesiones':
      return almacen.sesiones.guardar(escritura.id, escritura.datos);
  }
}

/** Lo que se sabe del registro que se edita, por si ya no está en la base. */
export interface LugarDeLaEscritura {
  readonly letra?: Pick<DatosDeLetra, 'libretaId' | 'titulo'>;
  readonly libreta?: Pick<DatosDeLibreta, 'nombre'>;
}

async function recuperarLetra(
  almacen: Almacen,
  { id, contenido }: Extract<Escritura, { recurso: 'letras' }>,
  { letra, libreta }: LugarDeLaEscritura,
): Promise<void> {
  if (letra === undefined) throw new RegistroAusente();
  try {
    // `leer` no distingue una libreta dañada, que no se debe pisar, de una que no está.
    await almacen.libretas.modificar(letra.libretaId, (datos) => datos);
  } catch (error) {
    if (!(error instanceof RegistroAusente) || libreta === undefined) throw error;
    await almacen.libretas.guardar(letra.libretaId, { ...libreta, pronunciaciones: [] });
  }
  await almacen.letras.guardar(id, { ...letra, ...contenido, copiaDe: null });
}

/**
 * Escribe lo que el usuario acaba de hacer. Si otra pestaña borró esa letra o esa libreta, vuelve:
 * vale lo que se escribió. Nunca termina bien sin haber guardado.
 */
export async function aplicarORecuperar(
  almacen: Almacen | null,
  escritura: Escritura,
  lugar: LugarDeLaEscritura,
): Promise<'guardada' | 'recuperada'> {
  if (almacen === null) throw new FallaLocal('La copia local no está disponible.');
  try {
    await aplicarEscritura(almacen, escritura);
    return 'guardada';
  } catch (error) {
    if (!(error instanceof RegistroAusente)) throw error;
    if (escritura.recurso === 'letras') {
      await recuperarLetra(almacen, escritura, lugar);
      return 'recuperada';
    }
    if (escritura.recurso !== 'libretas' || lugar.libreta === undefined) throw error;
    const { id, pronunciaciones } = escritura;
    await almacen.libretas.guardar(id, { ...lugar.libreta, pronunciaciones });
    return 'recuperada';
  }
}
