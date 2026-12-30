import type { DatosDeLetra, ResultadoDeCambio } from '@rhymelab/contratos';
import type { RegistroLocal } from '../almacen/tipos';
import { ErrorDeApi } from '../red/cliente';
import { mensajeDeError } from '../red/mensajes';

export interface PasosDeRestauracion {
  /** Guarda, sube lo pendiente y baja lo nuevo. Falla si no se pudo. */
  readonly ponerAlDia: () => Promise<void>;
  readonly leerLetra: () => Promise<
    Pick<RegistroLocal<unknown>, 'version' | 'pendiente'> | undefined
  >;
  /** Pide la restauración sobre la versión que se conoce aquí. */
  readonly enviar: (versionConocida: number) => Promise<ResultadoDeCambio<DatosDeLetra>>;
}

export type DesenlaceDeRestauracion =
  /** `alDia`: el texto restaurado ya está en este dispositivo. */
  | { readonly estado: 'restaurada'; readonly alDia: boolean }
  /** La letra cambió en otro dispositivo: lo restaurado quedó en una copia. */
  | { readonly estado: 'enCopia'; readonly alDia: boolean }
  /** Hay cambios que no se pudieron subir: restaurar los dejaría en una copia. */
  | { readonly estado: 'sinSubir'; readonly motivo: string }
  | { readonly estado: 'eliminada' };

async function sePudo(tarea: Promise<void>): Promise<boolean> {
  try {
    await tarea;
    return true;
  } catch (error) {
    console.warn('Se restauró, pero no se pudo traer el resultado.', error);
    return false;
  }
}

/** Restaura una versión sin perder lo escrito aquí: primero sube todo, y lo reemplazado se archiva. */
export async function restaurar({
  ponerAlDia,
  leerLetra,
  enviar,
}: PasosDeRestauracion): Promise<DesenlaceDeRestauracion> {
  try {
    await ponerAlDia();
  } catch (error) {
    return { estado: 'sinSubir', motivo: mensajeDeError(error) };
  }
  const letra = await leerLetra();
  if (letra === undefined) return { estado: 'eliminada' };
  if (letra.pendiente) {
    return { estado: 'sinSubir', motivo: 'El servidor no admitió tus últimos cambios en esta letra.' };
  }

  const resultado = await enviar(letra.version);
  if (resultado.estado !== 'aplicado' && resultado.estado !== 'copia_en_conflicto') {
    throw new ErrorDeApi(409, 'error_interno', 'El servidor no admitió la restauración.');
  }
  // La trae la sincronización, igual que un cambio hecho en otro dispositivo.
  const alDia = await sePudo(ponerAlDia());
  return { estado: resultado.estado === 'aplicado' ? 'restaurada' : 'enCopia', alDia };
}
