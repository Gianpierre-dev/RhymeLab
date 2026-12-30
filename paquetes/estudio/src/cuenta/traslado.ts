import { ID_DE_AJUSTES } from '@rhymelab/contratos';
import { sonIguales } from '../almacen/fusion';
import type { Almacen, Coleccion } from '../almacen/tipos';
import { letraDeEstreno, LIBRETA_DE_ESTRENO } from './estreno';

export interface OpcionesDeTraslado {
  /** Llevar también la letra de ejemplo que nadie tocó. */
  readonly conEstreno: boolean;
}

async function copiarTodo<T>(
  origen: Coleccion<T>,
  destino: Coleccion<T>,
  seLleva: (id: string, datos: T) => boolean = () => true,
): Promise<void> {
  for (const { id, datos } of await origen.listar()) {
    if (seLleva(id, datos)) await destino.guardar(id, datos);
  }
}

/** Las letras de ejemplo que siguen como las creó la app, sin nada grabado encima. */
async function letrasSinEstrenar(almacen: Almacen): Promise<Set<string>> {
  const conTomas = new Set((await almacen.tomas.listar()).map(({ datos }) => datos.letraId));
  const intactas = (await almacen.letras.listar()).filter(
    ({ id, datos }) => !conTomas.has(id) && sonIguales(datos, letraDeEstreno(datos.libretaId)),
  );
  return new Set(intactas.map(({ id }) => id));
}

/**
 * Pasa a la base de una cuenta lo que se hizo sin ella, con los mismos identificadores, y vacía
 * el origen al final. Si se interrumpe, se puede repetir: no duplica nada.
 */
export async function trasladar(
  origen: Almacen,
  destino: Almacen,
  { conEstreno }: OpcionesDeTraslado,
): Promise<void> {
  const seQuedan = conEstreno ? new Set<string>() : await letrasSinEstrenar(origen);
  const letras = (await origen.letras.listar()).filter(({ id }) => !seQuedan.has(id));
  const libretasEnUso = new Set(letras.map(({ datos }) => datos.libretaId));

  await copiarTodo(
    origen.libretas,
    destino.libretas,
    (id, datos) => conEstreno || libretasEnUso.has(id) || !sonIguales(datos, LIBRETA_DE_ESTRENO),
  );
  for (const { id, datos } of letras) await destino.letras.guardar(id, datos);
  if ((await destino.ajustes.leer(ID_DE_AJUSTES)) === undefined) {
    await copiarTodo(origen.ajustes, destino.ajustes);
  }
  await copiarTodo(origen.pistas, destino.pistas);
  await copiarTodo(origen.sesiones, destino.sesiones);
  await copiarTodo(origen.estimulos, destino.estimulos);
  await copiarTodo(origen.tomas, destino.tomas);
  await destino.recordar({
    ...(await origen.leerDispositivo()),
    ...(await destino.leerDispositivo()),
  });
  await origen.vaciar();
}
