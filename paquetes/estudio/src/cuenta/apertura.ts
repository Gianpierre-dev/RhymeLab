import { abrirAlmacen, nombreDeLaBase } from '../almacen/almacen-indexeddb';
import { rescatarEscrituras, type Deposito } from '../almacen/rescate';
import type { Almacen } from '../almacen/tipos';
import { conTurno } from '../red/turno';
import { guardarCuenta, leerCuenta, leerPorTrasladar } from './cuenta-guardada';
import { terminarTraslado, trasladar } from './traslado';

/**
 * Termina o retira un traslado que se cortó. Corre al abrir la base de la cuenta, antes de
 * mostrarla y de sincronizar. Si otra pestaña está ingresando, espera a que acabe.
 */
export async function resolverTraslado(
  almacen: Almacen,
  deposito: Deposito,
  cuentaId: string,
  nombreDelOrigen: string = nombreDeLaBase(null),
): Promise<void> {
  await conTurno(async () => {
    const origen = await abrirAlmacen({ nombre: nombreDelOrigen });
    try {
      const usuario = leerCuenta(deposito);
      const porTrasladar = usuario?.id === cuentaId ? leerPorTrasladar(deposito) : null;
      if (porTrasladar === null) {
        await terminarTraslado(origen, almacen);
        return;
      }
      await rescatarEscrituras(deposito, origen);
      await trasladar(origen, almacen, porTrasladar);
      guardarCuenta(deposito, usuario);
    } finally {
      origen.cerrar();
    }
  });
}
