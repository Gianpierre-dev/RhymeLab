import type { Ingreso, Registro, Usuario } from '@rhymelab/contratos';
import { abrirAlmacen, nombreDeLaBase } from '../almacen/almacen-indexeddb';
import { FallaLocal, motivoDe } from '../almacen/motivo';
import type { Almacen } from '../almacen/tipos';
import type { CopiaLocal } from '../copia-local.svelte';
import { ErrorDeApi, pedir } from '../red/cliente';
import { conTurno } from '../red/turno';
import type { Cuenta } from './cuenta.svelte';
import { pedirUsuario } from './sesion';
import { trasladar } from './traslado';

/*
 * Cada cuenta tiene su base en el navegador, y quien no tiene cuenta, la suya.
 * - Al ingresar, lo hecho sin cuenta pasa a la base de la cuenta y desde ahí sube.
 * - Al salir, la base de la cuenta se queda en el navegador con todo lo que tenga, incluso sin
 *   subir, pero la app vuelve a la base sin cuenta. Solo se ve de nuevo al ingresar con esa cuenta.
 * Cambiar de base recarga la página: nada en memoria puede quedar apuntando a la anterior.
 */

export type Credenciales =
  | { readonly ruta: '/api/registro'; readonly datos: Registro }
  | { readonly ruta: '/api/ingreso'; readonly datos: Ingreso };

async function pasarALaCuenta(origen: Almacen, usuario: Usuario, conEstreno: boolean) {
  const destino = await abrirAlmacen({ nombre: nombreDeLaBase(usuario.id) });
  try {
    await trasladar(origen, destino, { conEstreno });
  } finally {
    destino.cerrar();
  }
}

/**
 * Primero se recuerda la cuenta, que puede fallar, y recién entonces se tocan los datos. Si el
 * traslado falla, la app sigue sin cuenta y con todo a la vista.
 */
async function ingresarConLoHecho(
  copia: CopiaLocal,
  cuenta: Cuenta,
  usuario: Usuario,
  conEstreno: boolean,
): Promise<void> {
  cuenta.recordar(usuario, { conEstreno });
  let pasado = false;
  try {
    await copia.conTodoGuardado(async (almacen) => {
      await pasarALaCuenta(almacen, usuario, conEstreno);
      pasado = true;
    });
  } catch (error) {
    cuenta.recordar(null);
    throw new FallaLocal(
      `No se pudieron pasar tus letras a la cuenta. ${motivoDe(error)} Siguen en este navegador, sin cuenta.`,
      { cause: error },
    );
  }
  // Sin copia local no se pudo pasar nada: se intentará al abrir la cuenta.
  if (!pasado) return;
  try {
    cuenta.recordar(usuario);
  } catch (error) {
    console.warn('El traslado terminó, pero no se pudo anotar.', error);
  }
}

/** Si cambia la cuenta, recarga la página. */
export async function entrar(
  { ruta, datos }: Credenciales,
  copia: CopiaLocal,
  cuenta: Cuenta,
): Promise<void> {
  await copia.guardarTodo();
  const usuario = await conTurno(async () => {
    const ingresado = await pedirUsuario(ruta, { metodo: 'POST', cuerpo: datos });
    if (ingresado.id === cuenta.usuario?.id) return ingresado;
    // Una cuenta que ya existe tiene sus letras: la de ejemplo solo estorbaría.
    const conEstreno = ruta === '/api/registro';
    if (cuenta.usuario === null) await ingresarConLoHecho(copia, cuenta, ingresado, conEstreno);
    else cuenta.recordar(ingresado);
    return ingresado;
  });
  if (usuario.id !== cuenta.usuario?.id) location.reload();
  else cuenta.sincronizarYa();
}

export async function salir(copia: CopiaLocal, cuenta: Cuenta): Promise<void> {
  await copia.guardarTodo();
  await conTurno(async () => {
    try {
      await pedir('/api/salida', { metodo: 'POST' });
    } catch (error) {
      // Sin sesión en el servidor ya no hay de dónde salir.
      if (!(error instanceof ErrorDeApi && error.estado === 401)) throw error;
    }
    cuenta.recordar(null);
  });
  location.reload();
}
