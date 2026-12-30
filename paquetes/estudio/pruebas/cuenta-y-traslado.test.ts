import 'fake-indexeddb/auto';
import { ID_DE_AJUSTES, type DatosDeAjuste, type DatosDeLetra } from '@rhymelab/contratos';
import { beforeEach, describe, expect, it } from 'vitest';
import { abrirAlmacen, nombreDeLaBase } from '../src/almacen/almacen-indexeddb';
import { apartarEscrituras, rescatarEscrituras } from '../src/almacen/rescate';
import type { Almacen, DatosDePista, DatosDeToma } from '../src/almacen/tipos';
import { FallaLocal } from '../src/almacen/motivo';
import { guardarCuenta, leerCuenta, leerPorTrasladar } from '../src/cuenta/cuenta-guardada';
import { letraDeEstreno, LIBRETA_DE_ESTRENO } from '../src/cuenta/estreno';
import { trasladar } from '../src/cuenta/traslado';
import { AJUSTES_DE_RITMO_INICIALES } from '../src/logica/transporte';
import { erroresDeFormulario } from '../src/red/mensajes';
import { DepositoEnMemoria } from './ayudas';

const LIBRETA_ID = '11111111-1111-4111-8111-111111111111';
const OTRA_LIBRETA_ID = '22222222-2222-4222-8222-222222222222';
const LETRA_ID = '33333333-3333-4333-8333-333333333333';
const OTRA_LETRA_ID = '44444444-4444-4444-8444-444444444444';
const PISTA_ID = '55555555-5555-4555-8555-555555555555';
const TOMA_ID = '77777777-7777-4777-8777-777777777777';
const LETRA: DatosDeLetra = { ...letraDeEstreno(LIBRETA_ID), titulo: 'Mía', texto: 'mío' };
const AJUSTES: DatosDeAjuste = { perfil: 'caribeno', tolerancia: 'flexible', alcanceVersos: 8 };
const PISTA: DatosDePista = {
  nombre: 'beat.wav',
  archivo: new Blob([new Uint8Array([1, 2, 250])], { type: 'audio/wav' }),
  bpm: 93.5,
  compas: { pulsos: 4, figura: 4 },
  primerTiempo: 0,
};
const TOMA: DatosDeToma = {
  letraId: LETRA_ID,
  audio: new Blob([new Uint8Array([82])], { type: 'audio/wav' }),
  duracionSegundos: 1,
  inicioDePista: 0,
  latencia: 0,
  desfase: 0,
  beat: { pista: null, ajustes: AJUSTES_DE_RITMO_INICIALES },
  grabadaEn: '2026-12-29T10:00:00.000Z',
};
const USUARIO = { id: LIBRETA_ID, nombre: 'Ana', email: 'ana@prueba.test' };

let origen: Almacen;
let destino: Almacen;
const idsDe = async (almacen: Almacen, recurso: 'libretas' | 'letras') =>
  (await almacen[recurso].listar()).map(({ id }) => id);

/** Lo que crea la app la primera vez que se abre. */
async function estrenar(almacen: Almacen): Promise<void> {
  await almacen.libretas.guardar(LIBRETA_ID, LIBRETA_DE_ESTRENO);
  await almacen.letras.guardar(LETRA_ID, letraDeEstreno(LIBRETA_ID));
}

beforeEach(async () => {
  origen = await abrirAlmacen({ nombre: crypto.randomUUID() });
  destino = await abrirAlmacen({ nombre: crypto.randomUUID() });
});

describe('trasladar', () => {
  it('pasa todo, con sus archivos, listo para subir, y vacía el origen', async () => {
    await origen.libretas.guardar(LIBRETA_ID, LIBRETA_DE_ESTRENO);
    await origen.letras.guardar(LETRA_ID, LETRA);
    await origen.ajustes.guardar(ID_DE_AJUSTES, AJUSTES);
    await origen.pistas.guardar(PISTA_ID, PISTA);
    await origen.tomas.guardar(TOMA_ID, TOMA);
    await origen.recordar({ letraAbierta: LETRA_ID, pistaAbierta: PISTA_ID });
    await trasladar(origen, destino, { conEstreno: false });

    expect(await destino.letras.leer(LETRA_ID)).toMatchObject({ version: 0, pendiente: true, datos: LETRA });
    expect((await destino.ajustes.leer(ID_DE_AJUSTES))?.datos).toEqual(AJUSTES);
    const pista = await destino.pistas.leer(PISTA_ID);
    expect([...new Uint8Array((await pista?.datos.archivo?.arrayBuffer()) ?? [])]).toEqual([1, 2, 250]);
    expect(await destino.tomas.listar()).toHaveLength(1);
    expect(await destino.leerDispositivo()).toEqual({ letraAbierta: LETRA_ID, pistaAbierta: PISTA_ID });
    expect((await destino.cambios.tomar('letras')).map(({ id }) => id)).toEqual([LETRA_ID]);

    expect(await origen.estaPorEstrenar()).toBe(true);
    expect(await origen.letras.listar()).toEqual([]);
    expect(await origen.cambios.tomar('letras')).toEqual([]);
    expect(await origen.leerDispositivo()).toEqual({});
  });

  it('no lleva la letra de ejemplo intacta a una cuenta que ya existe', async () => {
    await estrenar(origen);
    await trasladar(origen, destino, { conEstreno: false });
    expect(await destino.estaPorEstrenar()).toBe(true);
    expect(await destino.letras.listar()).toEqual([]);
  });

  it('en una cuenta recién creada sí la lleva', async () => {
    await estrenar(origen);
    await trasladar(origen, destino, { conEstreno: true });
    expect(await idsDe(destino, 'letras')).toEqual([LETRA_ID]);
  });

  it('la letra de ejemplo editada es del usuario; la libreta va con ella', async () => {
    await estrenar(origen);
    await origen.letras.modificar(LETRA_ID, (datos) => ({ ...datos, texto: `${datos.texto}!` }));
    await trasladar(origen, destino, { conEstreno: false });
    expect(await idsDe(destino, 'letras')).toEqual([LETRA_ID]);
    expect(await idsDe(destino, 'libretas')).toEqual([LIBRETA_ID]);
  });

  it('deja el ejemplo pero lleva otra letra de la misma libreta', async () => {
    await estrenar(origen);
    await origen.letras.guardar(OTRA_LETRA_ID, LETRA);
    await trasladar(origen, destino, { conEstreno: false });
    expect(await idsDe(destino, 'letras')).toEqual([OTRA_LETRA_ID]);
    expect(await idsDe(destino, 'libretas')).toEqual([LIBRETA_ID]);
  });

  it('una toma grabada sobre el ejemplo lo hace del usuario', async () => {
    await estrenar(origen);
    await origen.tomas.guardar(TOMA_ID, TOMA);
    await trasladar(origen, destino, { conEstreno: false });
    expect(await idsDe(destino, 'letras')).toEqual([LETRA_ID]);
    expect(await destino.tomas.listar()).toHaveLength(1);
  });

  it('se suma a lo que la cuenta ya tenía, sin cambiar sus ajustes ni su letra abierta', async () => {
    await destino.libretas.guardar(OTRA_LIBRETA_ID, { nombre: 'De la cuenta', pronunciaciones: [] });
    await destino.ajustes.guardar(ID_DE_AJUSTES, { ...AJUSTES, perfil: 'castellano' });
    await destino.recordar({ pistaAbierta: OTRA_LETRA_ID });
    await origen.libretas.guardar(LIBRETA_ID, { nombre: 'Suelta', pronunciaciones: [] });
    await origen.ajustes.guardar(ID_DE_AJUSTES, AJUSTES);
    await origen.recordar({ pistaAbierta: PISTA_ID });
    await trasladar(origen, destino, { conEstreno: false });
    expect(await idsDe(destino, 'libretas')).toEqual([LIBRETA_ID, OTRA_LIBRETA_ID]);
    expect((await destino.ajustes.leer(ID_DE_AJUSTES))?.datos.perfil).toBe('castellano');
    expect(await destino.leerDispositivo()).toEqual({ pistaAbierta: OTRA_LETRA_ID });
  });

  it('si algo falla, el origen queda entero y se puede repetir', async () => {
    await origen.libretas.guardar(LIBRETA_ID, { nombre: 'Suelta', pronunciaciones: [] });
    await origen.letras.guardar(LETRA_ID, LETRA);
    destino.cerrar();
    await expect(trasladar(origen, destino, { conEstreno: false })).rejects.toThrow();
    expect(await idsDe(origen, 'letras')).toEqual([LETRA_ID]);
  });

  it('lo propio del dispositivo se queda también en el origen', async () => {
    const vista = { filtro: 'todas', minimoInternas: 2, ecos: true, calcos: true } as const;
    await origen.recordar({ vista, letraAbierta: LETRA_ID });
    await trasladar(origen, destino, { conEstreno: false });
    expect(await origen.leerDispositivo()).toEqual({ vista });
    expect((await destino.leerDispositivo()).vista).toEqual(vista);
  });
});

describe('cuenta guardada', () => {
  it('recuerda quién es y se olvida al salir', () => {
    const deposito = new DepositoEnMemoria();
    expect(leerCuenta(deposito)).toBeNull();
    guardarCuenta(deposito, USUARIO);
    expect(leerCuenta(deposito)).toEqual(USUARIO);
    guardarCuenta(deposito, null);
    expect(leerCuenta(deposito)).toBeNull();
    expect(leerCuenta(null)).toBeNull();
  });

  it('guarda solo lo necesario, y algo ilegible cuenta como sin cuenta', () => {
    const deposito = new DepositoEnMemoria();
    guardarCuenta(deposito, { ...USUARIO, contrasena: 'secreta' } as typeof USUARIO);
    const clave = deposito.key(0) ?? '';
    expect(deposito.getItem(clave)).not.toContain('secreta');
    for (const roto of ['{', '{"id":1}', '{"id":"no-es-uuid","nombre":"","email":""}']) {
      deposito.setItem(clave, roto);
      expect(leerCuenta(deposito)).toBeNull();
    }
  });

  it('si no se puede guardar, lo dice con claridad y no queda nada', () => {
    const lleno = new DepositoEnMemoria();
    lleno.setItem = () => {
      throw new DOMException('Lleno', 'QuotaExceededError');
    };
    for (const deposito of [lleno, null]) {
      expect(() => guardarCuenta(deposito, USUARIO)).toThrow('no permite recordar tu cuenta');
    }
    const falla = erroresDeFormulario(new FallaLocal('Dicho para el usuario.'));
    expect(falla.general).toBe('Dicho para el usuario.');
    expect(leerCuenta(lleno)).toBeNull();
  });

  it('recuerda junto a la cuenta el traslado sin terminar, hasta que termina', () => {
    const deposito = new DepositoEnMemoria();
    expect(leerPorTrasladar(deposito)).toBeNull();
    guardarCuenta(deposito, USUARIO, { conEstreno: true });
    expect(leerCuenta(deposito)).toEqual(USUARIO);
    expect(leerPorTrasladar(deposito)).toEqual({ conEstreno: true });
    guardarCuenta(deposito, USUARIO);
    expect(leerPorTrasladar(deposito)).toBeNull();
    expect(leerPorTrasladar(null)).toBeNull();
  });

  it('cada cuenta tiene su base, y quien no tiene cuenta usa la de siempre', () => {
    expect(nombreDeLaBase(null)).toBe('rhymelab');
    expect(nombreDeLaBase('uno')).not.toBe(nombreDeLaBase('dos'));
    expect(nombreDeLaBase('uno')).not.toBe(nombreDeLaBase(null));
  });
});

describe('rescate por cuenta', () => {
  it('lo apartado en una cuenta solo se recupera en ella', async () => {
    const deposito = new DepositoEnMemoria();
    for (const almacen of [origen, destino]) await almacen.letras.guardar(LETRA_ID, LETRA);
    const contenido = { texto: 'apartado', rimasManuales: [], acentosForzados: [] };
    const escritura = { recurso: 'letras', id: LETRA_ID, contenido } as const;
    apartarEscrituras(deposito, 'pestana', [escritura], Date.now(), USUARIO.id);

    await rescatarEscrituras(deposito, origen, null);
    await rescatarEscrituras(deposito, origen, OTRA_LIBRETA_ID);
    expect((await origen.letras.leer(LETRA_ID))?.datos.texto).toBe('mío');
    await rescatarEscrituras(deposito, destino, USUARIO.id);
    expect((await destino.letras.leer(LETRA_ID))?.datos.texto).toBe('apartado');
  });

  it('lo apartado sin cuenta no entra en ninguna', async () => {
    const deposito = new DepositoEnMemoria();
    await destino.letras.guardar(LETRA_ID, LETRA);
    const contenido = { texto: 'sin cuenta', rimasManuales: [], acentosForzados: [] };
    apartarEscrituras(deposito, 'p', [{ recurso: 'letras', id: LETRA_ID, contenido }], Date.now());
    await rescatarEscrituras(deposito, destino, USUARIO.id);
    expect((await destino.letras.leer(LETRA_ID))?.datos.texto).toBe('mío');
    expect(deposito.length).toBe(1);
  });
});
