import { createHash, randomUUID } from 'node:crypto';
import {
  CABECERA_DE_ENLACE,
  CUOTAS,
  esquemaError,
  esquemaLetraCompartida,
  esquemaRespuestaDeEnlaceNuevo,
  esquemaRespuestaDeEnlaces,
} from '@rhymelab/contratos';
import { eq, sql } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { enlaceCompartido, letra } from '../src/bd/esquema';
import {
  AJUSTE_DE_PRUEBA,
  crearEntorno,
  ID_DE_AJUSTES,
  ipNueva,
  letraDePrueba,
  MINUTO,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

const DIA = 24 * 60 * MINUTO;

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar('Ana Dueña');
});

const dentroDe = (ms: number) => new Date(entorno.reloj.leer().getTime() + ms).toISOString();

function pedirEnlace(letraId: string, cuerpo: unknown = {}) {
  return ana.pedir(`/api/letras/${letraId}/enlaces`, { metodo: 'POST', cuerpo });
}

async function compartir(letraId: string, cuerpo: unknown = {}) {
  const respuesta = await pedirEnlace(letraId, cuerpo);
  expect(respuesta.status).toBe(201);
  return v.parse(esquemaRespuestaDeEnlaceNuevo, await respuesta.json());
}

/** Abre un enlace sin sesión. */
function abrir(token: string, ip = ipNueva()) {
  return entorno.pedir('/api/letra-compartida', { cabeceras: { [CABECERA_DE_ENLACE]: token }, ip });
}

const revocar = (id: string) => ana.pedir(`/api/enlaces/${id}`, { metodo: 'DELETE' });

async function listar(letraId: string) {
  const respuesta = await ana.pedir(`/api/letras/${letraId}/enlaces`);
  expect(respuesta.status).toBe(200);
  return v.parse(esquemaRespuestaDeEnlaces, await respuesta.json()).enlaces;
}

describe('crear, listar y revocar', () => {
  it('el token es aleatorio, de 32 bytes, y en la base solo está su resumen', async () => {
    const letraId = await ana.crearLetra();
    const [uno, dos] = [await compartir(letraId), await compartir(letraId)];
    expect(uno.token).toMatch(/^[\w-]{43}$/);
    expect(uno.token).not.toBe(dos.token);

    const [fila] = await entorno.bd
      .select()
      .from(enlaceCompartido)
      .where(eq(enlaceCompartido.id, uno.enlace.id));
    const resumen = createHash('sha256').update(uno.token).digest('base64url');
    expect(fila).toMatchObject({ usuarioId: ana.id, letraId, resumenToken: resumen });
    expect(JSON.stringify(fila)).not.toContain(uno.token);
  });

  it('la lista trae los enlaces de esa letra, sin el token ni su resumen', async () => {
    const letraId = await ana.crearLetra();
    await compartir(await ana.crearLetra());
    const venceEn = dentroDe(DIA);
    const primero = await compartir(letraId, { venceEn });
    entorno.reloj.avanzar(MINUTO);
    const segundo = await compartir(letraId, { venceEn: null });
    await revocar(primero.enlace.id);

    const respuesta = await ana.pedir(`/api/letras/${letraId}/enlaces`);
    const cuerpo = await respuesta.text();
    expect(JSON.parse(cuerpo)).toEqual({
      enlaces: [
        segundo.enlace,
        { ...primero.enlace, venceEn, revocadoEn: entorno.reloj.leer().toISOString() },
      ],
    });
    expect(cuerpo).not.toContain(primero.token);
    expect(cuerpo).not.toMatch(/token|resumen/i);
  });

  it('revocar dos veces no cambia la fecha, y un enlace inventado da 404', async () => {
    const letraId = await ana.crearLetra();
    const { enlace } = await compartir(letraId);
    expect((await revocar(enlace.id)).status).toBe(204);
    const antes = await listar(letraId);
    entorno.reloj.avanzar(MINUTO);
    expect((await revocar(enlace.id)).status).toBe(204);
    expect(await listar(letraId)).toEqual(antes);
    expect(antes[0]?.revocadoEn).not.toBeNull();
    expect((await revocar(randomUUID())).status).toBe(404);
    expect((await revocar('abc')).status).toBe(404);
  });

  it('el vencimiento debe ser una fecha futura', async () => {
    const letraId = await ana.crearLetra();
    for (const venceEn of [dentroDe(0), dentroDe(-DIA), 'mañana', '9999-01-01T00:00:00Z', 5]) {
      const respuesta = await pedirEnlace(letraId, { venceEn });
      expect(respuesta.status, String(venceEn)).toBe(400);
      const { error } = v.parse(esquemaError, await respuesta.json());
      expect(error.detalles?.[0]?.campo).toBe('venceEn');
    }
    expect(await listar(letraId)).toEqual([]);
  });

  it('cuota: revocar o vencer libera un lugar, y los inactivos no se acumulan', async () => {
    const letraId = await ana.crearLetra();
    await entorno.bd.execute(sql`
      insert into enlace_compartido (usuario_id, id, letra_id, resumen_token, creado_en, revocado_en)
      select ${ana.id}, gen_random_uuid(), ${letraId}, gen_random_uuid()::text,
        now() - n * interval '1 minute', case when n > ${CUOTAS.enlaces - 1}::int then now() end
      from generate_series(1, ${CUOTAS.enlaces - 1 + CUOTAS.enlacesInactivos + 40}::int) n`);
    const { enlace } = await compartir(letraId, { venceEn: dentroDe(DIA) });
    const excedido = await pedirEnlace(letraId);
    expect(excedido.status).toBe(409);
    expect(await excedido.json()).toMatchObject({ error: { codigo: 'cuota_excedida' } });

    await revocar(enlace.id);
    await compartir(letraId, { venceEn: dentroDe(DIA) });
    expect((await pedirEnlace(letraId)).status).toBe(409);
    entorno.reloj.avanzar(2 * DIA);
    await compartir(letraId);
    const total = await entorno.bd.$count(enlaceCompartido, eq(enlaceCompartido.usuarioId, ana.id));
    expect(total).toBe(CUOTAS.enlaces + CUOTAS.enlacesInactivos);
  });
});

describe('abrir un enlace', () => {
  it('muestra la letra actual sin ningún dato del dueño', async () => {
    const libretaId = await ana.crearLibreta();
    const letraId = await ana.crearLetra({ libretaId, texto: 'versión compartida' });
    const { token, enlace } = await compartir(letraId);
    await ana.enviar('ajustes', {
      id: ID_DE_AJUSTES,
      versionConocida: 0,
      datos: { ...AJUSTE_DE_PRUEBA, perfil: 'caribeno' },
    });
    const correcciones = {
      rimasManuales: [
        [
          { inicio: 0, fin: 5 },
          { inicio: 13, fin: 20 },
        ],
      ],
      acentosForzados: [{ inicio: 0, fin: 5, tonica: 0 }],
    };
    const datos = letraDePrueba(libretaId, { titulo: 'Mi tema', ...correcciones });
    await ana.enviar('letras', { id: letraId, versionConocida: 1, datos });

    const respuesta = await abrir(token);
    expect(respuesta.status).toBe(200);
    const cuerpo = await respuesta.text();
    const compartida: unknown = JSON.parse(cuerpo);
    expect(compartida).toEqual({
      titulo: 'Mi tema',
      texto: datos.texto,
      ...correcciones,
      perfil: 'caribeno',
    });
    expect(v.is(esquemaLetraCompartida, compartida)).toBe(true);
    for (const dato of [ana.id, ana.email, 'Ana Dueña', letraId, libretaId, enlace.id]) {
      expect(cuerpo).not.toContain(dato);
    }
    expect(respuesta.headers.getSetCookie()).toEqual([]);
  });

  it('sin ajustes guardados usa el perfil latino', async () => {
    const { token } = await compartir(await ana.crearLetra());
    expect(await (await abrir(token)).json()).toMatchObject({ perfil: 'latino' });
  });

  it('revocado, vencido, inexistente y de letra eliminada dan el mismo 404', async () => {
    const revocado = await compartir(await ana.crearLetra());
    await revocar(revocado.enlace.id);
    const deEliminada = await ana.crearLetra();
    const eliminada = await compartir(deEliminada);
    const vencido = await compartir(await ana.crearLetra(), { venceEn: dentroDe(MINUTO) });
    expect((await abrir(vencido.token)).status).toBe(200);
    expect((await abrir(eliminada.token)).status).toBe(200);
    entorno.reloj.avanzar(MINUTO);
    // Solo la letra: el enlace debe caer aunque siga sin revocar.
    await entorno.bd
      .update(letra)
      .set({ eliminadoEn: entorno.reloj.leer() })
      .where(eq(letra.id, deEliminada));

    const respuestas = [];
    const casos = {
      revocado: revocado.token,
      vencido: vencido.token,
      eliminada: eliminada.token,
      inexistente: 'A'.repeat(43),
      malFormado: "x' or 1=1",
      vacio: '',
      largo: 'a'.repeat(5_000),
    };
    for (const [nombre, token] of Object.entries(casos)) {
      const respuesta = await abrir(token);
      expect(respuesta.status, nombre).toBe(404);
      respuestas.push({ cabeceras: [...respuesta.headers], cuerpo: await respuesta.text() });
    }
    const sinCabecera = await entorno.pedir('/api/letra-compartida', { ip: ipNueva() });
    expect(sinCabecera.status).toBe(404);
    for (const respuesta of respuestas) expect(respuesta).toEqual(respuestas[0]);
  });

  it('eliminar la letra o su libreta revoca los enlaces: recuperarla no los reabre', async () => {
    const libretaId = await ana.crearLibreta();
    const id = await ana.crearLetra({ libretaId });
    const otra = await ana.crearLetra({ libretaId });
    const ajena = await ana.crearLetra();
    const enlaces = [await compartir(id), await compartir(otra), await compartir(ajena)];
    const estados = async () => {
      const respuestas = [];
      for (const { token } of enlaces) respuestas.push((await abrir(token)).status);
      return respuestas;
    };
    await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    await ana.enviar('letras', { id, versionConocida: 2, datos: letraDePrueba(libretaId) });
    expect(await estados()).toEqual([404, 200, 200]);

    await ana.enviar('libretas', { id: libretaId, versionConocida: 1, eliminado: true });
    const datos = { nombre: 'De vuelta', pronunciaciones: [] };
    await ana.enviar('libretas', { id: libretaId, versionConocida: 2, datos });
    await ana.enviar('letras', { id: otra, versionConocida: 2, datos: letraDePrueba(libretaId) });
    expect(await estados()).toEqual([404, 404, 200]);
  });

  it('no se guarda en caché ni envía la dirección de la página', async () => {
    const { token } = await compartir(await ana.crearLetra());
    for (const respuesta of [await abrir(token), await abrir('otro')]) {
      expect(respuesta.headers.get('cache-control')).toBe('no-store');
      expect(respuesta.headers.get('referrer-policy')).toBe('no-referrer');
    }
  });

  it('tiene su propio límite por IP, también para enlaces que no existen', async () => {
    const { token } = await compartir(await ana.crearLetra());
    const ip = ipNueva();
    for (let i = 0; i < 120; i += 1) {
      expect((await abrir(i % 2 === 0 ? 'otro' : token, ip)).status).not.toBe(429);
    }
    const excedida = await abrir(token, ip);
    expect(excedida.status).toBe(429);
    expect(Number(excedida.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await abrir(token)).status).toBe(200);
    entorno.reloj.avanzar(5 * MINUTO);
    expect((await abrir(token, ip)).status).toBe(200);
  });

  it('un fallo de la base no escribe el token ni su resumen en los registros', async () => {
    const roto = await crearEntorno();
    const beto = await roto.registrar();
    const creado = await beto.pedir(`/api/letras/${await beto.crearLetra()}/enlaces`, {
      metodo: 'POST',
      cuerpo: {},
    });
    const { token } = v.parse(esquemaRespuestaDeEnlaceNuevo, await creado.json());
    await roto.bd.execute(sql`alter table letra drop column titulo cascade`);
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const respuesta = await roto.pedir('/api/letra-compartida', {
      cabeceras: { [CABECERA_DE_ENLACE]: token },
    });
    const escrito = espia.mock.calls.flat().map(String).join('\n');
    espia.mockRestore();
    await roto.cerrar();
    expect(respuesta.status).toBe(500);
    expect(escrito).toContain('GET /api/letra-compartida');
    expect(await respuesta.text()).not.toContain(token);
    expect(escrito).not.toContain(token);
    expect(escrito).not.toContain(createHash('sha256').update(token).digest('base64url'));
  });
});
