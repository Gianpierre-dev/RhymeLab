import { randomUUID } from 'node:crypto';
import { CABECERA_DE_ENLACE, type RespuestaDeEnlaceNuevo } from '@rhymelab/contratos';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { enlaceCompartido } from '../../src/bd/esquema';
import {
  crearEntorno,
  ipNueva,
  letraDePrueba,
  MINUTO,
  type Entorno,
  type UsuarioDePrueba,
} from '../ayudas';

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar('Ana');
});

const dentroDe = (ms: number) => new Date(entorno.reloj.leer().getTime() + ms).toISOString();

function pedirEnlace(letraId: string, cuerpo: unknown = {}) {
  return ana.pedir(`/api/letras/${letraId}/enlaces`, { metodo: 'POST', cuerpo });
}

async function compartir(letraId: string, cuerpo: unknown = {}) {
  const respuesta = await pedirEnlace(letraId, cuerpo);
  expect(respuesta.status).toBe(201);
  return (await respuesta.json()) as RespuestaDeEnlaceNuevo;
}

const abrir = (token: string, ip = ipNueva(), metodo = 'GET') =>
  entorno.pedir('/api/letra-compartida', {
    metodo,
    ip,
    cabeceras: { [CABECERA_DE_ENLACE]: token },
  });

describe('enlace compartido', () => {
  it('vence en el milisegundo exacto', async () => {
    const { token } = await compartir(await ana.crearLetra(), { venceEn: dentroDe(MINUTO) });
    entorno.reloj.avanzar(MINUTO - 1);
    expect((await abrir(token)).status).toBe(200);
    entorno.reloj.avanzar(1);
    expect((await abrir(token)).status).toBe(404);
  });

  it('rechaza vencimientos pasados, lejanos o mal escritos sin crear nada', async () => {
    const letraId = await ana.crearLetra();
    const malos = [dentroDe(-1), dentroDe(0), '2100-01-01T00:00:00Z', '+275760-09-13T00:00:00.000Z', 'infinity', '', 0, {}];
    const estados = [];
    for (const venceEn of malos) estados.push((await pedirEnlace(letraId, { venceEn })).status);
    expect(estados).toEqual(malos.map(() => 400));
    expect(await (await ana.pedir(`/api/letras/${letraId}/enlaces`)).json()).toEqual({ enlaces: [] });
  });

  it('rechaza una fecha que no existe en el calendario', async () => {
    const respuesta = await pedirEnlace(await ana.crearLetra(), { venceEn: '2027-02-30T00:00:00Z' });
    expect(respuesta.status).toBe(400);
  });

  it('letra de libreta eliminada, y token propio con sesión, dan la misma respuesta que uno inventado', async () => {
    const libretaId = await ana.crearLibreta();
    const { token } = await compartir(await ana.crearLetra({ libretaId }));
    await ana.enviar('libretas', { id: libretaId, versionConocida: 1, eliminado: true });
    const forma = async (respuesta: Response) => ({
      estado: respuesta.status,
      cabeceras: [...respuesta.headers],
      cuerpo: await respuesta.text(),
    });
    const inventado = await forma(await abrir('A'.repeat(43)));
    expect(inventado.estado).toBe(404);
    expect(await forma(await abrir(token))).toEqual(inventado);
    expect(await forma(await abrir('x'.repeat(200_000)))).toEqual(inventado);
    const conSesion = await ana.pedir('/api/letra-compartida', {
      cabeceras: { [CABECERA_DE_ENLACE]: token },
    });
    expect(await forma(conSesion)).toEqual(inventado);
  });

  it('variantes del token no abren', async () => {
    const { token } = await compartir(await ana.crearLetra());
    for (const otro of [token.toUpperCase(), token.slice(0, -1), `${token}=`, `${token},${token}`, `"${token}"`]) {
      expect((await abrir(otro)).status).toBe(404);
    }
    // Lo guardado en la base tampoco sirve como token.
    const [fila] = await entorno.bd
      .select()
      .from(enlaceCompartido)
      .where(eq(enlaceCompartido.usuarioId, ana.id));
    expect((await abrir(fila?.resumenToken ?? '')).status).toBe(404);
  });

  it('solo GET es público: otros métodos, subrutas y rutas parecidas no responden sin sesión', async () => {
    const { token } = await compartir(await ana.crearLetra());
    for (const metodo of ['HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      expect((await abrir(token, ipNueva(), metodo)).status, metodo).toBe(401);
    }
    const parecidas = [
      '/api/letra-compartida/x',
      '/api/letra-compartida/',
      '/api/letra-compartidas',
      '/api/letra-compartida%2F..%2Fsesion',
      '/api/letra-compartida;/sesion',
      '/api/letra%2Dcompartida/../busqueda?texto=a',
      '/api/enlaces',
      '/api/letras',
    ];
    for (const ruta of parecidas) {
      const { status } = await entorno.pedir(ruta, { cabeceras: { [CABECERA_DE_ENLACE]: token } });
      expect([401, 404], `${ruta}: ${status}`).toContain(status);
    }
  });

  it('las cabeceras de seguridad están en 200, 404 y 429', async () => {
    const { token } = await compartir(await ana.crearLetra());
    const ip = ipNueva();
    const respuestas = [await abrir(token, ip), await abrir('no', ip)];
    for (let i = 0; i < 119; i += 1) respuestas.push(await abrir('no', ip));
    const ultima = respuestas.at(-1);
    expect(ultima?.status).toBe(429);
    for (const respuesta of [respuestas[0], respuestas[1], ultima]) {
      expect(respuesta?.headers.get('cache-control')).toBe('no-store');
      expect(respuesta?.headers.get('referrer-policy')).toBe('no-referrer');
      expect(respuesta?.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });

  it('el límite no se esquiva con la cabecera del proxy ni cambiando de IPv6 en la misma red', async () => {
    const conProxy = await crearEntorno({ cabeceraIp: 'x-forwarded-for' });
    try {
      const contar = async (cabecera: (i: number) => string) => {
        let estado = 0;
        for (let i = 0; i < 121; i += 1) {
          const cabeceras = { 'x-forwarded-for': cabecera(i), [CABECERA_DE_ENLACE]: 'no' };
          estado = (await conProxy.pedir('/api/letra-compartida', { cabeceras })).status;
        }
        return estado;
      };
      expect(await contar((i) => `1.2.3.${i}, 9.9.9.9`)).toBe(429);
      expect(await contar((i) => `2001:db8:1:2::${i.toString(16)}`)).toBe(429);
      expect(await contar((i) => `basura-${i}`)).toBe(429);
    } finally {
      await conProxy.cerrar();
    }
  });

  it('el token no se escribe en consola en ningún camino normal', async () => {
    const espias = (['error', 'warn', 'info', 'log'] as const).map((nivel) =>
      vi.spyOn(console, nivel).mockImplementation(() => {}),
    );
    const { token, enlace } = await compartir(await ana.crearLetra());
    await abrir(token);
    await ana.pedir(`/api/enlaces/${enlace.id}`, { metodo: 'DELETE' });
    const cuerpo = await (await abrir(token)).text();
    const escrito = espias.flatMap(({ mock }) => mock.calls.flat().map(String)).join('\n');
    for (const espia of espias) espia.mockRestore();
    expect(escrito).not.toContain(token);
    expect(cuerpo).not.toContain(token);
  });

  it('una copia en conflicto no hereda el enlace, y el enlace sigue en la original', async () => {
    const libretaId = await ana.crearLibreta();
    const id = await ana.crearLetra({ libretaId, texto: 'original' });
    const { token } = await compartir(id);
    const datos = letraDePrueba(libretaId, { texto: 'del otro dispositivo' });
    expect(await ana.enviar('letras', { id, versionConocida: 0, datos })).toMatchObject({
      estado: 'copia_en_conflicto',
    });
    expect(await (await abrir(token)).json()).toMatchObject({ texto: 'original' });
  });
});

describe('aislamiento con el mismo identificador en dos cuentas', () => {
  it('historial, restauración, enlaces, búsqueda e índice no se mezclan', async () => {
    const beto = await entorno.registrar('Beto');
    const id = randomUUID();
    const deAna = letraDePrueba(await ana.crearLibreta(), { texto: 'zafiro de Ana' });
    const deBeto = letraDePrueba(await beto.crearLibreta(), { texto: 'rubi de Beto' });
    await ana.enviar('letras', { id, versionConocida: 0, datos: deAna });
    await beto.enviar('letras', { id, versionConocida: 0, datos: deBeto });
    const { token, enlace } = await compartir(id);

    const version = await beto.pedir(`/api/letras/${id}/versiones/1`);
    expect(await version.json()).toMatchObject({ texto: 'rubi de Beto' });
    expect(await (await beto.pedir(`/api/letras/${id}/enlaces`)).json()).toEqual({ enlaces: [] });
    expect((await beto.pedir(`/api/enlaces/${enlace.id}`, { metodo: 'DELETE' })).status).toBe(404);
    for (const texto of ['zafiro', 'ana']) {
      const respuesta = await beto.pedir(`/api/busqueda?texto=${texto}`);
      expect(await respuesta.json()).toMatchObject({ resultados: [] });
    }
    const restauracion = { metodo: 'POST', cuerpo: { idCambio: randomUUID(), versionConocida: 1 } };
    await beto.pedir(`/api/letras/${id}/versiones/1/restauracion`, restauracion);
    await beto.enviar('letras', { id, versionConocida: 2, eliminado: true });

    // Nada de lo que hizo Beto toca la letra ni el enlace de Ana.
    expect((await ana.traer('letras')).registros).toMatchObject([{ version: 1, datos: deAna }]);
    expect(await (await abrir(token)).json()).toMatchObject({ texto: 'zafiro de Ana' });
  });

  it('identificadores raros nunca dan 200 ni 500', async () => {
    const letraId = await ana.crearLetra();
    const beto = await entorno.registrar('Beto');
    const raros = [
      letraId.toUpperCase(),
      `{${letraId}}`,
      `urn:uuid:${letraId}`,
      letraId.replaceAll('-', ''),
      `${letraId}%00`,
      `%20${letraId}`,
      `${letraId}'%20or%20'1'='1`,
      '%2e%2e',
      '*',
      '00000000-0000-0000-0000-000000000000',
    ];
    for (const raro of raros) {
      for (const [metodo, ruta] of [
        ['GET', `/api/letras/${raro}/versiones`],
        ['GET', `/api/letras/${raro}/versiones/1`],
        ['GET', `/api/letras/${raro}/enlaces`],
        ['POST', `/api/letras/${raro}/enlaces`],
        ['DELETE', `/api/enlaces/${raro}`],
        ['GET', `/api/sincronizacion/sesiones/${raro}`],
        ['GET', `/api/sincronizacion/estimulos/${raro}`],
      ] as const) {
        const cuerpo = metodo === 'POST' ? {} : undefined;
        const respuesta = await beto.pedir(ruta, { metodo, cuerpo });
        expect(respuesta.status, `${metodo} ${ruta}`).toBe(404);
      }
    }
  });
});
