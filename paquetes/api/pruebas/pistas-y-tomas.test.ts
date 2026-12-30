import { randomUUID } from 'node:crypto';
import { CUOTAS, type Recurso } from '@rhymelab/contratos';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { archivo } from '../src/bd/esquema';
import {
  confirmar,
  crearEntorno,
  MINUTO,
  pedirSubida,
  pistaDePrueba,
  subirArchivo,
  tomaDePrueba,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

const HORA = 60 * MINUTO;
const ARCHIVO_INEXISTENTE = { estado: 'rechazado', motivo: 'archivo_inexistente' };

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
});

const claveDe = async (archivoId: string) =>
  (await entorno.bd.select().from(archivo).where(eq(archivo.id, archivoId)))[0]?.clave ?? '';
const existeObjeto = (clave: string) => entorno.almacenamiento.objetos.has(clave);
const eliminar = (recurso: Recurso, id: string, versionConocida: number) =>
  ana.enviar(recurso, { id, versionConocida, eliminado: true });

async function crearPista(archivoId?: string) {
  const id = randomUUID();
  const datos = pistaDePrueba(archivoId ?? (await subirArchivo(entorno, ana, 'pista')));
  const resultado = await ana.enviar('pistas', { id, versionConocida: 0, datos });
  return { id, datos, resultado, clave: await claveDe(datos.archivoId) };
}

async function crearToma(letraId: string) {
  const id = randomUUID();
  const datos = tomaDePrueba(letraId, await subirArchivo(entorno, ana, 'toma'));
  const resultado = await ana.enviar('tomas', { id, versionConocida: 0, datos });
  return { id, datos, resultado, clave: await claveDe(datos.archivoId) };
}

describe('metadatos', () => {
  it('una pista vuelve exactamente como se envió', async () => {
    const { id, datos, resultado } = await crearPista();
    expect(resultado).toMatchObject({ estado: 'aplicado', version: 1 });
    expect((await ana.traer('pistas')).registros).toMatchObject([{ id, version: 1, datos }]);
  });

  it('una toma vuelve exactamente como se envió, con pista o con el beat sintetizado', async () => {
    const letraId = await ana.crearLetra();
    const conPista = await crearToma(letraId);
    const archivoId = await subirArchivo(entorno, ana, 'toma');
    const base = tomaDePrueba(letraId, archivoId);
    const sinPista = { ...base, beat: { ...base.beat, pista: null } };
    const id = randomUUID();
    await ana.enviar('tomas', { id, versionConocida: 0, datos: sinPista });
    const { registros } = await ana.traer('tomas');
    expect(registros.map((registro) => !registro.eliminado && registro.datos)).toEqual([
      conPista.datos,
      sinPista,
    ]);
  });

  it('editar conserva el archivo, y un cambio reenviado no se duplica', async () => {
    const { id, datos, clave } = await crearPista();
    const cambio = {
      idCambio: randomUUID(),
      id,
      versionConocida: 1,
      datos: { ...datos, bpm: 88, nombre: 'otro' },
    };
    const primero = await ana.enviar('pistas', cambio);
    expect(primero).toMatchObject({ estado: 'aplicado', version: 2 });
    expect(await ana.enviar('pistas', cambio)).toEqual(primero);
    expect((await ana.traer('pistas')).registros).toMatchObject([
      { id, version: 2, datos: cambio.datos },
    ]);
    // Ya en uso, el archivo no vence.
    entorno.reloj.avanzar(48 * HORA);
    await pedirSubida(ana);
    expect(existeObjeto(clave)).toBe(true);
  });

  it('con una versión vieja informa el conflicto y no crea una copia', async () => {
    const { id, datos } = await crearPista();
    await ana.enviar('pistas', { id, versionConocida: 1, datos: { ...datos, bpm: 80 } });
    const tarde = { id, versionConocida: 1, datos: { ...datos, bpm: 70 } };
    expect(await ana.enviar('pistas', tarde)).toMatchObject({
      estado: 'conflicto',
      actual: { version: 2, datos: { bpm: 80 } },
    });
    expect((await ana.traer('pistas')).registros).toHaveLength(1);
  });

  it('rechaza una rejilla imposible', async () => {
    const datos = { ...pistaDePrueba(randomUUID()), bpm: 0 };
    const cambio = { idCambio: randomUUID(), id: randomUUID(), versionConocida: 0 };
    const cambios = [{ ...cambio, eliminado: false, datos }];
    expect((await ana.enviarCrudo('pistas', { cambios })).status).toBe(400);
  });
});

describe('archivo de una pista o una toma', () => {
  const enviar = (archivoId: string) =>
    ana.enviar('pistas', {
      id: randomUUID(),
      versionConocida: 0,
      datos: pistaDePrueba(archivoId),
    });

  it('debe existir y estar confirmado', async () => {
    expect(await enviar(randomUUID())).toMatchObject(ARCHIVO_INEXISTENTE);
    const { archivoId } = await pedirSubida(ana);
    expect(await enviar(archivoId)).toMatchObject(ARCHIVO_INEXISTENTE);
  });

  it('no puede ser de otro usuario', async () => {
    const beto = await entorno.registrar('Beto');
    const ajeno = await subirArchivo(entorno, beto, 'pista');
    expect(await enviar(ajeno)).toMatchObject(ARCHIVO_INEXISTENTE);
    expect((await ana.traer('pistas')).registros).toEqual([]);
  });

  it('debe ser de su clase', async () => {
    const deToma = await subirArchivo(entorno, ana, 'toma');
    expect(await enviar(deToma)).toMatchObject(ARCHIVO_INEXISTENTE);
  });

  it('no puede haber vencido', async () => {
    const vencido = await subirArchivo(entorno, ana, 'pista');
    entorno.reloj.avanzar(24 * HORA);
    expect(await enviar(vencido)).toMatchObject(ARCHIVO_INEXISTENTE);
  });

  it('no puede usarlo otro registro', async () => {
    const { datos } = await crearPista();
    expect(await enviar(datos.archivoId)).toMatchObject(ARCHIVO_INEXISTENTE);
  });

  it('al reemplazarlo se borra el anterior', async () => {
    const { id, datos, clave } = await crearPista();
    const archivoId = await subirArchivo(entorno, ana, 'pista');
    const cambio = { id, versionConocida: 1, datos: { ...datos, archivoId } };
    expect(await ana.enviar('pistas', cambio)).toMatchObject({ estado: 'aplicado' });
    expect(existeObjeto(clave)).toBe(false);
    expect(existeObjeto(await claveDe(archivoId))).toBe(true);
    expect((await ana.traer('pistas')).registros).toMatchObject([{ datos: { archivoId } }]);
  });

  it('ya en uso, confirmar otra vez dice que no vence', async () => {
    const { datos } = await crearPista();
    expect(await (await confirmar(ana, datos.archivoId)).json()).toEqual({
      archivoId: datos.archivoId,
      usarAntesDe: null,
    });
  });
});

describe('eliminar', () => {
  it('una pista: borra su objeto, y el borrado llega a los otros dispositivos', async () => {
    const { id, datos, clave } = await crearPista();
    expect(existeObjeto(clave)).toBe(true);
    expect(await eliminar('pistas', id, 1)).toMatchObject({ estado: 'aplicado', version: 2 });
    expect(existeObjeto(clave)).toBe(false);
    expect((await ana.traer('pistas')).registros).toMatchObject([
      { id, version: 2, eliminado: true },
    ]);
    const descarga = await ana.pedir(`/api/biblioteca/archivos/${datos.archivoId}/descarga`);
    expect(descarga.status).toBe(404);
  });

  it('recuperar una pista exige subir su archivo otra vez', async () => {
    const { id, datos } = await crearPista();
    await eliminar('pistas', id, 1);
    const recuperar = (archivoId: string) =>
      ana.enviar('pistas', { id, versionConocida: 2, datos: { ...datos, archivoId } });
    expect(await recuperar(datos.archivoId)).toMatchObject(ARCHIVO_INEXISTENTE);
    expect(await recuperar(await subirArchivo(entorno, ana, 'pista'))).toMatchObject({
      estado: 'aplicado',
      version: 3,
    });
  });

  it('una toma: borra su objeto', async () => {
    const { id, clave } = await crearToma(await ana.crearLetra());
    expect(await eliminar('tomas', id, 1)).toMatchObject({ estado: 'aplicado' });
    expect(existeObjeto(clave)).toBe(false);
  });

  it('una letra: elimina sus tomas con sus objetos, y no las de otra letra', async () => {
    const letraId = await ana.crearLetra();
    const suyas = [await crearToma(letraId), await crearToma(letraId)];
    const ajena = await crearToma(await ana.crearLetra());
    const { cursor } = await ana.traer('tomas');
    await eliminar('letras', letraId, 1);

    const { registros } = await ana.traer('tomas', `?desde=${cursor}`);
    expect(registros).toMatchObject(suyas.map(({ id }) => ({ id, version: 2, eliminado: true })));
    expect(suyas.map(({ clave }) => existeObjeto(clave))).toEqual([false, false]);
    expect(existeObjeto(ajena.clave)).toBe(true);
    // El dispositivo que borró la letra también envía el borrado de sus tomas.
    const [{ id } = { id: '' }] = suyas;
    expect(await eliminar('tomas', id, 1)).toMatchObject({ estado: 'aplicado', version: 2 });
  });

  it('una libreta: elimina las tomas de sus letras con sus objetos', async () => {
    const libretaId = await ana.crearLibreta();
    const { id, clave } = await crearToma(await ana.crearLetra({ libretaId }));
    const { cursor } = await ana.traer('tomas');
    await eliminar('libretas', libretaId, 1);
    expect((await ana.traer('tomas', `?desde=${cursor}`)).registros).toMatchObject([
      { id, eliminado: true },
    ]);
    expect(existeObjeto(clave)).toBe(false);
  });
});

describe('letra de una toma', () => {
  it('debe existir, ser propia y no estar eliminada', async () => {
    const beto = await entorno.registrar('Beto');
    const eliminada = await ana.crearLetra();
    await eliminar('letras', eliminada, 1);
    const archivoId = await subirArchivo(entorno, ana, 'toma');
    for (const letraId of [randomUUID(), await beto.crearLetra(), eliminada]) {
      const datos = tomaDePrueba(letraId, archivoId);
      expect(await ana.enviar('tomas', { id: randomUUID(), versionConocida: 0, datos })).toMatchObject(
        { estado: 'rechazado', motivo: 'letra_inexistente' },
      );
    }
    expect((await ana.traer('tomas')).registros).toEqual([]);
  });
});

describe('cuota de registros', () => {
  const CUOTA_EXCEDIDA = { estado: 'rechazado', motivo: 'cuota_excedida' };

  it('pistas: no pasa del máximo', async () => {
    await entorno.bd.execute(sql`
      insert into pista (usuario_id, id, nombre, duracion_segundos, bpm, compas_pulsos, compas_figura,
        primer_tiempo_segundos, version, cambio, creado_en, actualizado_en)
      select ${ana.id}, gen_random_uuid(), '', 1, 90, 4, 4, 0, 1, -n, now(), now()
      from generate_series(1, ${CUOTAS.pistas - 1}::int) n`);
    expect((await crearPista()).resultado).toMatchObject({ estado: 'aplicado' });
    expect((await crearPista()).resultado).toMatchObject(CUOTA_EXCEDIDA);
  });

  it('tomas: no pasa del máximo', async () => {
    const letraId = await ana.crearLetra();
    await entorno.bd.execute(sql`
      insert into toma (usuario_id, id, letra_id, duracion_segundos, inicio_de_pista, latencia, desfase,
        grabada_en, bpm, compas_pulsos, compas_figura, primer_tiempo_segundos, loop_activo,
        loop_compas_inicial, loop_compases, velocidad, tono, version, cambio, creado_en, actualizado_en)
      select ${ana.id}, gen_random_uuid(), ${letraId}, 1, 0, 0, 0, now(), 90, 4, 4, 0, false, 0, 4, 1, 0,
        1, -n, now(), now()
      from generate_series(1, ${CUOTAS.tomas - 1}::int) n`);
    expect((await crearToma(letraId)).resultado).toMatchObject({ estado: 'aplicado' });
    expect((await crearToma(letraId)).resultado).toMatchObject(CUOTA_EXCEDIDA);
  });
});
