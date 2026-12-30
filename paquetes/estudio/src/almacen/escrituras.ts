import { ID_DE_AJUSTES, type DatosDeAjuste, type DatosDeLetra, type DatosDeLibreta } from '@rhymelab/contratos';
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
