import { describe, expect, it } from 'vitest';
import { AccesoDeUsuario } from '../src/bd/acceso-de-usuario';
import type { BaseDeDatos } from '../src/bd/conexion';

const USUARIO_A = '11111111-1111-4111-8111-111111111111';
const USUARIO_B = '22222222-2222-4222-8222-222222222222';

/** Cuenta las transacciones abiertas a la vez, que es lo que ocupa conexiones. */
function baseQueCuenta() {
  let abiertas = 0;
  let maximo = 0;
  const bd = {
    async transaction<T>(tarea: (tx: unknown) => Promise<T>): Promise<T> {
      abiertas += 1;
      maximo = Math.max(maximo, abiertas);
      try {
        return await tarea(bd);
      } finally {
        abiertas -= 1;
      }
    },
  } as unknown as BaseDeDatos;
  return { bd, maximo: () => maximo };
}

const pausa = () => new Promise<void>((resolver) => setTimeout(resolver, 5));

describe('turno de escritura por usuario', () => {
  it('las escrituras simultáneas de un usuario ocupan una sola conexión', async () => {
    const { bd, maximo } = baseQueCuenta();
    const acceso = new AccesoDeUsuario(bd, USUARIO_A);
    const orden: number[] = [];
    await Promise.all(
      [0, 1, 2, 3, 4].map((numero) =>
        acceso.transaccion(async () => {
          await pausa();
          orden.push(numero);
        }),
      ),
    );
    expect(maximo()).toBe(1);
    expect(orden).toEqual([0, 1, 2, 3, 4]);
  });

  it('usuarios distintos no se esperan entre sí', async () => {
    const { bd, maximo } = baseQueCuenta();
    await Promise.all(
      [USUARIO_A, USUARIO_B].map((usuario) => new AccesoDeUsuario(bd, usuario).transaccion(pausa)),
    );
    expect(maximo()).toBe(2);
  });

  it('una escritura que falla no detiene las siguientes y devuelve su error', async () => {
    const { bd } = baseQueCuenta();
    const acceso = new AccesoDeUsuario(bd, USUARIO_A);
    const fallida = acceso.transaccion(() => Promise.reject(new Error('falló')));
    const siguiente = acceso.transaccion(() => Promise.resolve('hecha'));
    await expect(fallida).rejects.toThrow('falló');
    await expect(siguiente).resolves.toBe('hecha');
  });

  it('una transacción dentro de otra no espera su propio turno', async () => {
    const { bd } = baseQueCuenta();
    const acceso = new AccesoDeUsuario(bd, USUARIO_A);
    const resultado = acceso.transaccion((tx) => tx.transaccion(() => Promise.resolve('anidada')));
    await expect(resultado).resolves.toBe('anidada');
  });
});
