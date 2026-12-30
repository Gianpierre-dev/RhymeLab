import { esquemaUsuario, type Usuario } from '@rhymelab/contratos';
import type { Deposito } from '../almacen/rescate';
import { validarCon } from '../almacen/validacion';

/**
 * Quién usa este navegador. Sirve para saber qué base abrir sin esperar a la red; la sesión
 * es otra cosa, vive en una cookie que la página no puede leer.
 */
const CLAVE = 'rhymelab.cuenta';

const comoUsuario = validarCon(esquemaUsuario);

export function leerCuenta(deposito: Deposito | null): Usuario | null {
  try {
    const leido = comoUsuario(JSON.parse(deposito?.getItem(CLAVE) ?? 'null'));
    return leido.valido ? leido.datos : null;
  } catch {
    return null;
  }
}

export function guardarCuenta(deposito: Deposito, usuario: Usuario | null): void {
  if (usuario === null) {
    deposito.removeItem(CLAVE);
    return;
  }
  const { id, nombre, email } = usuario;
  deposito.setItem(CLAVE, JSON.stringify({ id, nombre, email }));
}
