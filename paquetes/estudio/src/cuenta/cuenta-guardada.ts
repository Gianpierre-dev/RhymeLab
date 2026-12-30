import { esquemaUsuario, type Usuario } from '@rhymelab/contratos';
import { FallaLocal } from '../almacen/motivo';
import type { Deposito } from '../almacen/rescate';
import { validarCon } from '../almacen/validacion';

/**
 * Quién usa este navegador. Sirve para saber qué base abrir sin esperar a la red; la sesión
 * es otra cosa, vive en una cookie que la página no puede leer.
 */
const CLAVE = 'rhymelab.cuenta';

const comoUsuario = validarCon(esquemaUsuario);

/** Lo hecho sin cuenta que todavía no terminó de pasar a esta. */
export interface PorTrasladar {
  readonly conEstreno: boolean;
}

function leerGuardado(deposito: Deposito | null): unknown {
  try {
    return JSON.parse(deposito?.getItem(CLAVE) ?? 'null');
  } catch {
    return null;
  }
}

export function leerCuenta(deposito: Deposito | null): Usuario | null {
  const leido = comoUsuario(leerGuardado(deposito));
  return leido.valido ? leido.datos : null;
}

export function leerPorTrasladar(deposito: Deposito | null): PorTrasladar | null {
  const guardado = leerGuardado(deposito) as { porTrasladar?: Partial<PorTrasladar> } | null;
  const porTrasladar = guardado?.porTrasladar;
  return porTrasladar === undefined ? null : { conEstreno: porTrasladar.conEstreno === true };
}

/**
 * `porTrasladar` se guarda en la misma escritura que la cuenta: si la página se cierra justo
 * después, al volver a abrirla se sabe que falta el traslado.
 */
export function guardarCuenta(
  deposito: Deposito | null,
  usuario: Usuario | null,
  porTrasladar?: PorTrasladar,
): void {
  try {
    if (deposito === null) throw new Error('Sin localStorage.');
    if (usuario === null) {
      deposito.removeItem(CLAVE);
      return;
    }
    const { id, nombre, email } = usuario;
    deposito.setItem(CLAVE, JSON.stringify({ id, nombre, email, porTrasladar }));
  } catch (error) {
    throw new FallaLocal(
      'Este navegador no permite recordar tu cuenta: no queda espacio o el almacenamiento está bloqueado. Tus letras siguen aquí.',
      { cause: error },
    );
  }
}
