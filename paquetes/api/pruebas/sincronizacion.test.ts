import { randomUUID } from 'node:crypto';
import {
  ESQUEMAS_DE_RECURSO,
  type DatosDeLetra,
  type DatosDeLibreta,
  type Recurso,
} from '@rhymelab/contratos';
import { and, asc, eq } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  acentoForzado,
  letra,
  letraVersion,
  libreta,
  pronunciacionSilaba,
  rimaManualRango,
} from '../src/bd/esquema';
import {
  AJUSTE_DE_PRUEBA,
  crearEntorno,
  ID_DE_AJUSTES,
  letraDePrueba,
  libretaDePrueba,
  MINUTO,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

let entorno: Entorno;
let ana: UsuarioDePrueba;
let libretaId: string;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
  libretaId = await ana.crearLibreta();
});

async function crearLetra(cambios: Partial<DatosDeLetra> = {}): Promise<string> {
  const id = randomUUID();
  const datos = letraDePrueba(libretaId, cambios);
  await ana.enviar('letras', { id, versionConocida: 0, datos });
  return id;
}

function filasDeLetra(id: string) {
  return entorno.bd
    .select()
    .from(letra)
    .where(and(eq(letra.usuarioId, ana.id), eq(letra.id, id)));
}

function versionesDe(id: string) {
  return entorno.bd
    .select()
    .from(letraVersion)
    .where(and(eq(letraVersion.usuarioId, ana.id), eq(letraVersion.letraId, id)))
    .orderBy(asc(letraVersion.version));
}

describe('ida y vuelta de cada recurso', () => {
  it('libretas: conserva el diccionario con su orden y lo reemplaza completo', async () => {
    const id = randomUUID();
    const datos: DatosDeLibreta = {
      nombre: 'Jerga',
      pronunciaciones: [
        {
          palabra: 'zeta',
          silabas: [
            { fonemas: 'se', nucleo: 'e', tonica: true, letras: 2 },
            { fonemas: 'ta', nucleo: 'a', tonica: false, letras: 2 },
          ],
        },
        { palabra: 'flow', silabas: [{ fonemas: 'flou', nucleo: 'o', tonica: true, letras: 4 }] },
      ],
    };
    await ana.enviar('libretas', { id, versionConocida: 0, datos });
    const primera = await ana.pedir(`/api/sincronizacion/libretas/${id}`);
    expect(primera.status).toBe(200);
    expect(await primera.json()).toMatchObject({ id, version: 1, eliminado: false, datos });

    const nuevos = { nombre: 'Jerga 2', pronunciaciones: datos.pronunciaciones.slice(1) };
    const resultado = await ana.enviar('libretas', { id, versionConocida: 1, datos: nuevos });
    expect(resultado).toMatchObject({ estado: 'aplicado', id, version: 2 });
    const segunda = await ana.pedir(`/api/sincronizacion/libretas/${id}`);
    expect(await segunda.json()).toMatchObject({ version: 2, datos: nuevos });
    const silabas = await entorno.bd
      .select()
      .from(pronunciacionSilaba)
      .where(eq(pronunciacionSilaba.libretaId, id));
    expect(silabas.map(({ palabra }) => palabra)).toEqual(['flow']);
  });

  it('letras: conserva texto, rimas manuales y acentos forzados', async () => {
    const datos = {
      titulo: 'Ágil',
      texto: 'mente frágil 🎤\r\nsiempre ágil',
      rimasManuales: [
        [
          { inicio: 0, fin: 5 },
          { inicio: 17, fin: 24 },
        ],
        [
          { inicio: 6, fin: 12 },
          { inicio: 25, fin: 29 },
        ],
      ],
      acentosForzados: [
        { inicio: 0, fin: 5, tonica: 1 },
        { inicio: 6, fin: 12, tonica: null },
      ],
    };
    const id = await crearLetra(datos);
    const respuesta = await ana.pedir(`/api/sincronizacion/letras/${id}`);
    expect(await respuesta.json()).toMatchObject({ datos: letraDePrueba(libretaId, datos) });

    const rangos = await entorno.bd
      .select()
      .from(rimaManualRango)
      .where(eq(rimaManualRango.letraId, id));
    expect(rangos).toHaveLength(4);

    await ana.enviar('letras', {
      id,
      versionConocida: 1,
      datos: letraDePrueba(libretaId, { acentosForzados: datos.acentosForzados.slice(0, 1) }),
    });
    expect(await entorno.bd.$count(rimaManualRango, eq(rimaManualRango.letraId, id))).toBe(0);
    expect(await entorno.bd.$count(acentoForzado, eq(acentoForzado.letraId, id))).toBe(1);
  });

  it('ajustes: guarda un alcance numérico o de toda la letra', async () => {
    const id = ID_DE_AJUSTES;
    await ana.enviar('ajustes', { id, versionConocida: 0, datos: AJUSTE_DE_PRUEBA });
    expect((await ana.traer('ajustes')).registros).toMatchObject([{ datos: AJUSTE_DE_PRUEBA }]);
    const datos = { ...AJUSTE_DE_PRUEBA, alcanceVersos: 'todo' as const };
    await ana.enviar('ajustes', { id, versionConocida: 1, datos });
    expect((await ana.traer('ajustes')).registros).toMatchObject([{ version: 2, datos }]);
  });
});

describe('conflicto de versiones', () => {
  it('conserva ambas letras: la del servidor intacta y la enviada como copia', async () => {
    const id = await crearLetra({ texto: 'original' });
    const desdeElCelular = letraDePrueba(libretaId, { texto: 'desde el celular' });
    const desdeLaPc = letraDePrueba(libretaId, {
      texto: 'desde la pc',
      acentosForzados: [{ inicio: 0, fin: 5, tonica: 0 }],
    });
    await ana.enviar('letras', { id, versionConocida: 1, datos: desdeElCelular });
    const resultado = await ana.enviar('letras', { id, versionConocida: 1, datos: desdeLaPc });

    expect(resultado).toMatchObject({
      estado: 'copia_en_conflicto',
      id,
      actual: { id, version: 2, datos: desdeElCelular },
      copia: { version: 1, eliminado: false, datos: { ...desdeLaPc, copiaDe: id } },
    });
    if (resultado.estado !== 'copia_en_conflicto') return;
    expect(resultado.copia.id).not.toBe(id);

    const { registros } = await ana.traer('letras');
    expect(registros).toEqual([resultado.actual, resultado.copia]);
    expect((await versionesDe(resultado.copia.id)).map(({ texto }) => texto)).toEqual([
      'desde la pc',
    ]);
  });

  it('editar una letra borrada en otro dispositivo tampoco pierde el texto', async () => {
    const id = await crearLetra();
    await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    const datos = letraDePrueba(libretaId, { texto: 'seguí escribiendo' });
    const resultado = await ana.enviar('letras', { id, versionConocida: 1, datos });
    expect(resultado).toMatchObject({
      estado: 'copia_en_conflicto',
      actual: { id, version: 2, eliminado: true },
      copia: { datos: { texto: 'seguí escribiendo', copiaDe: id } },
    });
  });

  it('borrar con una versión vieja no borra lo que se escribió después', async () => {
    const id = await crearLetra();
    const datos = letraDePrueba(libretaId, { texto: 'más nuevo' });
    await ana.enviar('letras', { id, versionConocida: 1, datos });
    const resultado = await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    expect(resultado).toMatchObject({ estado: 'conflicto', actual: { version: 2, datos } });
    expect((await filasDeLetra(id))[0]?.eliminadoEn).toBeNull();
  });

  it.each([
    ['libretas', libretaDePrueba({ nombre: 'Vieja' }), libretaDePrueba({ nombre: 'Nueva' })],
    ['ajustes', AJUSTE_DE_PRUEBA, { ...AJUSTE_DE_PRUEBA, perfil: 'castellano' as const }],
  ] as const)('%s: no guarda y devuelve lo que hay en el servidor', async (recurso, uno, dos) => {
    const id = recurso === 'ajustes' ? ID_DE_AJUSTES : randomUUID();
    await ana.enviar(recurso, { id, versionConocida: 0, datos: dos });
    const antes = await ana.traer(recurso);
    const resultado = await ana.enviar(recurso, { id, versionConocida: 0, datos: uno });
    expect(resultado).toMatchObject({ estado: 'conflicto', id, actual: { version: 1, datos: dos } });
    expect(await ana.traer(recurso)).toEqual(antes);
  });

  it('solo el servidor marca una copia, y el usuario puede quitar la marca', async () => {
    const ajena = randomUUID();
    const id = await crearLetra({ copiaDe: ajena });
    expect((await filasDeLetra(id))[0]?.copiaDe).toBeNull();

    const resultado = await ana.enviar('letras', {
      id,
      versionConocida: 0,
      datos: letraDePrueba(libretaId, { texto: 'copia' }),
    });
    if (resultado.estado !== 'copia_en_conflicto' || !('datos' in resultado.copia)) {
      throw new Error('Se esperaba una copia en conflicto');
    }
    const { id: idCopia, datos } = resultado.copia;
    await ana.enviar('letras', { id: idCopia, versionConocida: 1, datos });
    expect((await filasDeLetra(idCopia))[0]?.copiaDe).toBe(id);
    await ana.enviar('letras', {
      id: idCopia,
      versionConocida: 2,
      datos: { ...datos, copiaDe: null },
    });
    expect((await filasDeLetra(idCopia))[0]?.copiaDe).toBeNull();
  });
});

describe('idempotencia', () => {
  it('reenviar un cambio guardado responde lo mismo y no crea versiones', async () => {
    const id = randomUUID();
    const cambio = {
      idCambio: randomUUID(),
      id,
      versionConocida: 0,
      datos: letraDePrueba(libretaId),
    };
    const primero = await ana.enviar('letras', cambio);
    const despues = await ana.traer('letras');
    entorno.reloj.avanzar(10 * MINUTO);
    const segundo = await ana.enviar('letras', cambio);

    expect(primero).toMatchObject({ estado: 'aplicado', version: 1 });
    expect(segundo).toEqual(primero);
    expect(await ana.traer('letras')).toEqual(despues);
    expect(await versionesDe(id)).toHaveLength(1);
  });

  it('reenviarlo después de que otro dispositivo guardó no crea una copia', async () => {
    const id = await crearLetra();
    const cambio = {
      idCambio: randomUUID(),
      id,
      versionConocida: 1,
      datos: letraDePrueba(libretaId, { texto: 'dos' }),
    };
    await ana.enviar('letras', cambio);
    const datos = letraDePrueba(libretaId, { texto: 'tres' });
    await ana.enviar('letras', { id, versionConocida: 2, datos });

    expect(await ana.enviar('letras', cambio)).toMatchObject({ estado: 'aplicado', version: 2 });
    expect((await ana.traer('letras')).registros).toMatchObject([{ id, version: 3, datos }]);
  });

  it('reenviar un conflicto devuelve la misma copia', async () => {
    const id = await crearLetra();
    const cambio = {
      idCambio: randomUUID(),
      id,
      versionConocida: 0,
      datos: letraDePrueba(libretaId, { texto: 'en conflicto' }),
    };
    const primero = await ana.enviar('letras', cambio);
    expect(primero.estado).toBe('copia_en_conflicto');
    expect(await ana.enviar('letras', cambio)).toEqual(primero);
    expect((await ana.traer('letras')).registros).toHaveLength(2);
  });

  it('dos envíos simultáneos del mismo cambio guardan uno solo', async () => {
    const id = randomUUID();
    const cambio = {
      idCambio: randomUUID(),
      id,
      versionConocida: 0,
      datos: letraDePrueba(libretaId),
    };
    const resultados = await Promise.all([
      ana.enviar('letras', cambio),
      ana.enviar('letras', cambio),
    ]);
    expect(resultados[0]).toEqual(resultados[1]);
    expect((await ana.traer('letras')).registros).toMatchObject([{ id, version: 1 }]);
  });

  it('un identificador de cambio no sirve para otro registro', async () => {
    const idCambio = randomUUID();
    const datos = letraDePrueba(libretaId);
    await ana.enviar('letras', { idCambio, id: randomUUID(), versionConocida: 0, datos });
    const otro = randomUUID();
    const resultado = await ana.enviar('letras', { idCambio, id: otro, versionConocida: 0, datos });
    expect(resultado).toMatchObject({ estado: 'rechazado', motivo: 'cambio_reutilizado' });
    expect(await filasDeLetra(otro)).toEqual([]);
  });

  it('borrar dos veces deja un solo borrado', async () => {
    const id = await crearLetra();
    await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    const otra = await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    expect(otra).toMatchObject({ estado: 'aplicado', version: 2 });
    expect((await filasDeLetra(id))[0]?.version).toBe(2);
  });
});

describe('historial de versiones', () => {
  const guardar = (id: string, versionConocida: number, texto: string) =>
    ana.enviar('letras', { id, versionConocida, datos: letraDePrueba(libretaId, { texto }) });

  it('deja al menos 5 minutos entre dos versiones consecutivas', async () => {
    const id = await crearLetra({ texto: 'v1' });
    entorno.reloj.avanzar(5 * MINUTO - 1);
    await guardar(id, 1, 'v2');
    expect((await versionesDe(id)).map(({ texto }) => texto)).toEqual(['v1']);
    expect((await filasDeLetra(id))[0]).toMatchObject({ texto: 'v2', version: 2 });

    entorno.reloj.avanzar(1);
    await guardar(id, 2, 'v3');
    const versiones = await versionesDe(id);
    expect(versiones.map(({ texto, version }) => [version, texto])).toEqual([
      [1, 'v1'],
      [3, 'v3'],
    ]);
    const [primera, segunda] = versiones.map(({ creadoEn }) => creadoEn.getTime());
    expect((segunda ?? 0) - (primera ?? 0)).toBe(5 * MINUTO);

    entorno.reloj.avanzar(4 * MINUTO);
    await guardar(id, 3, 'v4');
    expect(await versionesDe(id)).toHaveLength(2);
  });

  it('cada letra lleva su propia cuenta, y borrar no crea versiones', async () => {
    const una = await crearLetra({ texto: 'una' });
    const otra = await crearLetra({ texto: 'otra' });
    expect(await versionesDe(una)).toHaveLength(1);
    expect(await versionesDe(otra)).toHaveLength(1);
    entorno.reloj.avanzar(10 * MINUTO);
    await ana.enviar('letras', { id: una, versionConocida: 1, eliminado: true });
    expect(await versionesDe(una)).toHaveLength(1);
  });
});

describe('libreta eliminada', () => {
  it('elimina también sus letras, y cada una llega a los otros dispositivos', async () => {
    const otraLibreta = await ana.crearLibreta();
    const una = await crearLetra({ texto: 'una' });
    const dos = await crearLetra({ texto: 'dos' });
    await ana.enviar('letras', { id: dos, versionConocida: 1, datos: letraDePrueba(libretaId) });
    const yaEliminada = await crearLetra();
    await ana.enviar('letras', { id: yaEliminada, versionConocida: 1, eliminado: true });
    const aSalvo = randomUUID();
    const datos = letraDePrueba(otraLibreta);
    await ana.enviar('letras', { id: aSalvo, versionConocida: 0, datos });
    // Otro usuario con los mismos identificadores: no debe enterarse.
    const beto = await entorno.registrar();
    await beto.enviar('libretas', { id: libretaId, versionConocida: 0, datos: libretaDePrueba() });
    await beto.enviar('letras', { id: una, versionConocida: 0, datos: letraDePrueba(libretaId) });
    const deBeto = await beto.traer('letras');
    const { cursor } = await ana.traer('letras');

    const borrado = { idCambio: randomUUID(), id: libretaId, versionConocida: 1, eliminado: true };
    expect(await ana.enviar('libretas', { ...borrado, eliminado: true })).toMatchObject({
      estado: 'aplicado',
      version: 2,
    });

    const novedades = await ana.traer('letras', `?desde=${cursor}&limite=1`);
    expect(novedades).toMatchObject({ hayMas: true, registros: [{ id: una, eliminado: true }] });
    const resto = await ana.traer('letras', `?desde=${novedades.cursor}`);
    expect([...novedades.registros, ...resto.registros]).toMatchObject([
      { id: una, version: 2, eliminado: true },
      { id: dos, version: 3, eliminado: true },
    ]);
    expect(resto.registros).toHaveLength(1);
    expect((await filasDeLetra(una))[0]).toMatchObject({ texto: 'una', libretaId });
    expect((await filasDeLetra(aSalvo))[0]?.eliminadoEn).toBeNull();
    expect(await beto.traer('letras')).toEqual(deBeto);

    // Reenviar el borrado no vuelve a numerar nada, y la secuencia sigue sin repetirse.
    await ana.enviar('libretas', { ...borrado, eliminado: true });
    expect((await ana.traer('letras', `?desde=${resto.cursor}`)).registros).toEqual([]);
    await ana.enviar('letras', { id: aSalvo, versionConocida: 1, datos });
    const ultima = await ana.traer('letras', `?desde=${resto.cursor}`);
    expect(ultima.registros).toMatchObject([{ id: aSalvo, version: 2 }]);
  });

  it('no admite letras: ni nuevas, ni movidas, ni recuperadas, ni copias', async () => {
    const otraLibreta = await ana.crearLibreta();
    const dentro = await crearLetra();
    const fuera = randomUUID();
    const datosDeFuera = letraDePrueba(otraLibreta);
    await ana.enviar('letras', { id: fuera, versionConocida: 0, datos: datosDeFuera });
    await ana.enviar('libretas', { id: libretaId, versionConocida: 1, eliminado: true });
    const antes = await ana.traer('letras');

    const datos = letraDePrueba(libretaId, { texto: 'nuevo' });
    const intentos = [
      { id: randomUUID(), versionConocida: 0 },
      { id: fuera, versionConocida: 1 },
      { id: dentro, versionConocida: 2 },
      { id: dentro, versionConocida: 1 },
    ];
    for (const intento of intentos) {
      expect(await ana.enviar('letras', { ...intento, datos })).toMatchObject({
        estado: 'rechazado',
        motivo: 'libreta_inexistente',
      });
    }
    expect(await ana.traer('letras')).toEqual(antes);

    // Lo escrito se puede salvar en otra libreta.
    const salvado = { id: dentro, versionConocida: 2, datos: { ...datos, libretaId: otraLibreta } };
    expect(await ana.enviar('letras', salvado)).toMatchObject({ estado: 'aplicado', version: 3 });
  });
});

describe('traer cambios', () => {
  it('pagina por cursor, sin repetir ni saltarse registros', async () => {
    const ids = [await crearLetra(), await crearLetra(), await crearLetra()];
    const primera = await ana.traer('letras', '?limite=2');
    expect(primera.registros.map(({ id }) => id)).toEqual(ids.slice(0, 2));
    expect(primera.hayMas).toBe(true);
    const segunda = await ana.traer('letras', `?desde=${primera.cursor}&limite=2`);
    expect(segunda.registros.map(({ id }) => id)).toEqual(ids.slice(2));
    expect(segunda.hayMas).toBe(false);
    const vacia = await ana.traer('letras', `?desde=${segunda.cursor}`);
    expect(vacia).toEqual({ registros: [], cursor: segunda.cursor, hayMas: false });
  });

  it('un cambio vuelve a aparecer, y un borrado llega sin su contenido', async () => {
    const una = await crearLetra({ texto: 'secreto' });
    const otra = await crearLetra();
    const { cursor } = await ana.traer('letras');
    await ana.enviar('letras', { id: una, versionConocida: 1, eliminado: true });
    const { registros } = await ana.traer('letras', `?desde=${cursor}`);
    expect(registros).toEqual([
      { id: una, version: 2, actualizadoEn: expect.any(String) as string, eliminado: true },
    ]);
    expect((await ana.traer('letras')).registros.map(({ id }) => id)).toEqual([otra, una]);
  });

  it('una letra eliminada se puede recuperar conociendo su versión', async () => {
    const id = await crearLetra();
    await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    const datos = letraDePrueba(libretaId, { texto: 'de vuelta' });
    await ana.enviar('letras', { id, versionConocida: 2, datos });
    expect((await ana.traer('letras')).registros).toMatchObject([
      { id, version: 3, eliminado: false, datos },
    ]);
  });

  it('las respuestas cumplen los esquemas compartidos', async () => {
    const cambio = (id: string, versionConocida: number, destino = libretaId) => ({
      idCambio: randomUUID(),
      id,
      versionConocida,
      eliminado: false,
      datos: letraDePrueba(destino),
    });
    const cambios = [
      cambio(await crearLetra(), 1),
      cambio(await crearLetra(), 0),
      cambio(randomUUID(), 3),
      cambio(randomUUID(), 0, randomUUID()),
    ];
    const envio = await ana.enviarCrudo('letras', { cambios });
    const { respuestaDeEnvio, respuestaDeTraida } = ESQUEMAS_DE_RECURSO.letras;
    const { resultados } = v.parse(respuestaDeEnvio, await envio.json());
    expect(resultados.map(({ estado }) => estado)).toEqual([
      'aplicado',
      'copia_en_conflicto',
      'inexistente',
      'rechazado',
    ]);
    const traida = await ana.pedir('/api/sincronizacion/letras');
    expect(v.is(respuestaDeTraida, await traida.json())).toBe(true);
  });
});

describe('validación', () => {
  const base = () => ({ idCambio: randomUUID(), id: randomUUID(), versionConocida: 0 });
  const conDatos = (datos: unknown) => ({ cambios: [{ ...base(), eliminado: false, datos }] });

  it.each<[string, Recurso, () => unknown]>([
    ['sin cambios', 'letras', () => ({ cambios: [] })],
    ['demasiados cambios', 'letras', () => ({
      cambios: Array.from({ length: 51 }, () => ({ ...base(), eliminado: true })),
    })],
    ['dos cambios del mismo registro', 'letras', () => {
      const cambio = conDatos(letraDePrueba(libretaId)).cambios[0];
      return {
        cambios: [
          cambio,
          { ...cambio, idCambio: randomUUID(), id: cambio?.id.toUpperCase(), versionConocida: 1 },
        ],
      };
    }],
    ['identificador inválido', 'letras', () => ({
      cambios: [{ ...base(), id: '1', eliminado: true }],
    })],
    ['versión negativa', 'letras', () => ({
      cambios: [{ ...base(), versionConocida: -1, eliminado: true }],
    })],
    ['campo desconocido', 'letras', () =>
      conDatos({ ...letraDePrueba(libretaId), usuarioId: randomUUID() })],
    ['rango fuera del texto', 'letras', () =>
      conDatos(letraDePrueba(libretaId, { texto: 'sol', acentosForzados: [{ inicio: 0, fin: 4, tonica: 0 }] }))],
    ['rango vacío', 'letras', () =>
      conDatos(letraDePrueba(libretaId, { acentosForzados: [{ inicio: 2, fin: 2, tonica: 0 }] }))],
    ['acentos encimados', 'letras', () =>
      conDatos(letraDePrueba(libretaId, {
        acentosForzados: [
          { inicio: 0, fin: 5, tonica: 0 },
          { inicio: 4, fin: 6, tonica: 0 },
        ],
      }))],
    ['rima de un solo fragmento', 'letras', () =>
      conDatos(letraDePrueba(libretaId, { rimasManuales: [[{ inicio: 0, fin: 5 }]] }))],
    ['carácter nulo', 'letras', () => conDatos(letraDePrueba(libretaId, { texto: 'a\0b' }))],
    ['texto enorme', 'letras', () =>
      conDatos(letraDePrueba(libretaId, { texto: 'a'.repeat(100_001) }))],
    ['palabra repetida', 'libretas', () => {
      const entrada = {
        palabra: 'sol',
        silabas: [{ fonemas: 'sol', nucleo: 'o', tonica: true, letras: 3 }],
      };
      return conDatos({ nombre: 'x', pronunciaciones: [entrada, entrada] });
    }],
    ['núcleo que no está en la sílaba', 'libretas', () =>
      conDatos({
        nombre: 'x',
        pronunciaciones: [
          { palabra: 'sol', silabas: [{ fonemas: 'sol', nucleo: 'a', tonica: true, letras: 3 }] },
        ],
      })],
    ['ajustes con otro identificador', 'ajustes', () => conDatos(AJUSTE_DE_PRUEBA)],
  ])('rechaza el envío completo: %s', async (_nombre, recurso, cuerpo) => {
    const antes = [await entorno.bd.$count(letra), await entorno.bd.$count(libreta)];
    const respuesta = await ana.enviarCrudo(recurso, cuerpo());
    expect(respuesta.status).toBe(400);
    const { error } = (await respuesta.json()) as {
      error: { codigo: string; detalles: { campo: string; mensaje: string }[] };
    };
    expect(error.codigo).toBe('datos_invalidos');
    expect(error.detalles.length).toBeGreaterThan(0);
    for (const { mensaje } of error.detalles) expect(mensaje).not.toMatch(/Invalid|Expected/);
    expect([await entorno.bd.$count(letra), await entorno.bd.$count(libreta)]).toEqual(antes);
  });

  it.each(['?desde=-1', '?desde=x', '?limite=0', '?limite=101'])(
    'rechaza la consulta %s',
    async (consulta) => {
      const respuesta = await ana.pedir(`/api/sincronizacion/letras${consulta}`);
      expect(respuesta.status).toBe(400);
      expect(await respuesta.json()).toMatchObject({ error: { codigo: 'datos_invalidos' } });
    },
  );

  it('un recurso o un identificador que no existen responden 404', async () => {
    for (const ruta of ['usuarios', 'constructor', `letras/${randomUUID()}`, 'letras/no-es-uuid']) {
      expect((await ana.pedir(`/api/sincronizacion/${ruta}`)).status, ruta).toBe(404);
    }
  });
});
