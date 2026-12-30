import { randomUUID } from 'node:crypto';
import {
  CUOTAS,
  esquemaRespuestaDeVersiones,
  esquemaVersionDeLetra,
  type DatosDeLetra,
  type ResultadoDeCambio,
} from '@rhymelab/contratos';
import { and, eq, sql } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { letra, letraVersion } from '../src/bd/esquema';
import { crearEntorno, letraDePrueba, MINUTO, type Entorno, type UsuarioDePrueba } from './ayudas';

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

/** Guarda cada texto como una versión, con diez minutos entre una y otra. */
async function crearHistorial(...guardados: Partial<DatosDeLetra>[]): Promise<string> {
  const id = randomUUID();
  for (const [versionConocida, cambios] of guardados.entries()) {
    await ana.enviar('letras', { id, versionConocida, datos: letraDePrueba(libretaId, cambios) });
    entorno.reloj.avanzar(10 * MINUTO);
  }
  return id;
}

async function listar(id: string) {
  const respuesta = await ana.pedir(`/api/letras/${id}/versiones`);
  expect(respuesta.status).toBe(200);
  return v.parse(esquemaRespuestaDeVersiones, await respuesta.json()).versiones;
}

function pedirRestauracion(id: string, version: number, cuerpo: unknown) {
  return ana.pedir(`/api/letras/${id}/versiones/${version}/restauracion`, {
    metodo: 'POST',
    cuerpo,
  });
}

async function restaurar(id: string, version: number, versionConocida: number, idCambio = randomUUID()) {
  const respuesta = await pedirRestauracion(id, version, { idCambio, versionConocida });
  expect(respuesta.status).toBe(200);
  return (await respuesta.json()) as ResultadoDeCambio<DatosDeLetra>;
}

async function leerLetra(id: string): Promise<DatosDeLetra> {
  const respuesta = await ana.pedir(`/api/sincronizacion/letras/${id}`);
  return ((await respuesta.json()) as { datos: DatosDeLetra }).datos;
}

describe('versiones de una letra', () => {
  it('se listan de la más reciente a la más antigua, sin su texto', async () => {
    const id = await crearHistorial(
      { titulo: 'Uno', texto: 'primero' },
      { titulo: 'Dos', texto: 'el segundo' },
    );
    await crearHistorial({ titulo: 'De otra letra' });
    const respuesta = await ana.pedir(`/api/letras/${id}/versiones`);
    const cuerpo = await respuesta.text();
    expect(v.parse(esquemaRespuestaDeVersiones, JSON.parse(cuerpo)).versiones).toMatchObject([
      { version: 2, titulo: 'Dos', caracteres: 10 },
      { version: 1, titulo: 'Uno', caracteres: 7 },
    ]);
    expect(cuerpo).not.toMatch(/primero|segundo/);
  });

  it('se lee una con su texto', async () => {
    const id = await crearHistorial({ titulo: 'Uno', texto: 'primero' }, { texto: 'segundo' });
    const respuesta = await ana.pedir(`/api/letras/${id}/versiones/1`);
    expect(respuesta.status).toBe(200);
    const version = v.parse(esquemaVersionDeLetra, await respuesta.json());
    expect(version).toMatchObject({ version: 1, titulo: 'Uno', texto: 'primero' });
  });

  it.each(['9', '0', '-1', 'abc', '99999999999', '2147483648'])(
    'la versión «%s» no existe: 404',
    async (version) => {
      const id = await crearHistorial({});
      expect((await ana.pedir(`/api/letras/${id}/versiones/${version}`)).status).toBe(404);
      const cuerpo = { idCambio: randomUUID(), versionConocida: 1 };
      const ruta = `/api/letras/${id}/versiones/${version}/restauracion`;
      expect((await ana.pedir(ruta, { metodo: 'POST', cuerpo })).status).toBe(404);
    },
  );

  it('una letra eliminada no tiene historial', async () => {
    const id = await crearHistorial({});
    await ana.enviar('letras', { id, versionConocida: 1, eliminado: true });
    expect((await ana.pedir(`/api/letras/${id}/versiones`)).status).toBe(404);
    expect((await ana.pedir(`/api/letras/${id}/versiones/1`)).status).toBe(404);
    const cuerpo = { idCambio: randomUUID(), versionConocida: 2 };
    expect((await pedirRestauracion(id, 1, cuerpo)).status).toBe(404);
  });
});

describe('restaurar una versión', () => {
  it('guarda la letra con ese contenido, sin borrar el historial posterior', async () => {
    const id = await crearHistorial({ titulo: 'Uno', texto: 'primero' }, { texto: 'segundo' });
    expect(await restaurar(id, 1, 2)).toMatchObject({ id, estado: 'aplicado', version: 3 });
    expect(await leerLetra(id)).toMatchObject({ libretaId, titulo: 'Uno', texto: 'primero' });
    expect((await listar(id)).map(({ version }) => version)).toEqual([3, 2, 1]);
    // Llega a los otros dispositivos como cualquier cambio.
    const { registros } = await ana.traer('letras');
    expect(registros).toMatchObject([{ id, version: 3 }]);
  });

  it('cada restauración queda en el historial, sin esperar cinco minutos', async () => {
    const id = await crearHistorial({ texto: 'primero' }, { texto: 'segundo' });
    await restaurar(id, 1, 2);
    await restaurar(id, 2, 3);
    expect(await leerLetra(id)).toMatchObject({ texto: 'segundo' });
    expect((await listar(id)).map(({ version }) => version)).toEqual([4, 3, 2, 1]);
  });

  /** Una versión en el historial y, un minuto después, un guardado que no llegó a él. */
  async function crearSinArchivar(): Promise<string> {
    const id = randomUUID();
    for (const [versionConocida, texto] of ['archivado', 'sin archivar'].entries()) {
      const datos = letraDePrueba(libretaId, { titulo: texto, texto });
      await ana.enviar('letras', { id, versionConocida, datos });
      entorno.reloj.avanzar(MINUTO);
    }
    return id;
  }

  it('archiva lo que reemplaza con la fecha en que se guardó', async () => {
    const id = await crearSinArchivar();
    const guardadoEn = new Date(entorno.reloj.leer().getTime() - MINUTO).toISOString();
    await restaurar(id, 1, 2);
    expect(await listar(id)).toMatchObject([
      { version: 3, titulo: 'archivado' },
      { version: 2, titulo: 'sin archivar', creadoEn: guardadoEn },
      { version: 1, titulo: 'archivado' },
    ]);
  });

  it('si la restauración falla, no queda nada archivado', async () => {
    const id = await crearSinArchivar();
    const silencio = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Indexar es el último paso del guardado.
    await entorno.bd.execute(sql.raw(
      `alter table letra_busqueda add constraint falla check (letra_id <> '${id}') not valid`,
    ));
    const cuerpo = { idCambio: randomUUID(), versionConocida: 2 };
    const { status } = await pedirRestauracion(id, 1, cuerpo);
    await entorno.bd.execute(sql`alter table letra_busqueda drop constraint falla`);
    silencio.mockRestore();
    expect(status).toBe(500);
    expect(await leerLetra(id)).toMatchObject({ texto: 'sin archivar' });
    expect((await listar(id)).map(({ version }) => version)).toEqual([1]);
  });

  it('con el historial lleno, la poda respeta la archivada y la que se restaura', async () => {
    const id = await crearSinArchivar();
    const total = CUOTAS.versionesPorLetra;
    // Versiones 2 a 100 del historial; la letra va por la 101, sin archivar.
    await entorno.bd.execute(sql`
      insert into letra_version (usuario_id, letra_id, version, titulo, texto, creado_en)
      select ${ana.id}, ${id}, n, '', 'relleno', now() from generate_series(2, ${total}::int) n`);
    await entorno.bd.update(letra).set({ version: total + 1 }).where(eq(letra.id, id));
    await restaurar(id, 1, total + 1);
    const versiones = (await listar(id)).map(({ version }) => version);
    expect(versiones).toHaveLength(total);
    expect(versiones.slice(0, 2)).toEqual([total + 2, total + 1]);
    expect(versiones.slice(-2)).toEqual([4, 1]);
  });

  it('con una versión conocida vieja no sobrescribe: guarda una copia en conflicto', async () => {
    const id = await crearHistorial({ texto: 'primero' }, { texto: 'segundo' });
    const resultado = await restaurar(id, 1, 1);
    if (resultado.estado !== 'copia_en_conflicto') throw new Error(`Fue ${resultado.estado}`);
    expect(resultado.copia).toMatchObject({ datos: { texto: 'primero', copiaDe: id } });
    expect(resultado.actual).toMatchObject({ id, version: 2, datos: { texto: 'segundo' } });
    expect(await leerLetra(id)).toMatchObject({ texto: 'segundo' });
  });

  it('reenviar la misma restauración no la repite, aunque la letra haya cambiado después', async () => {
    const id = await crearHistorial({ texto: 'primero' }, { texto: 'segundo' });
    const idCambio = randomUUID();
    const primera = await restaurar(id, 1, 2, idCambio);
    const datos = letraDePrueba(libretaId, {
      texto: 'primero\ntercero',
      // Cae en lo que no cambiaría: restaurar ahora daría otros datos que la primera vez.
      acentosForzados: [{ inicio: 0, fin: 7, tonica: 0 }],
    });
    await ana.enviar('letras', { id, versionConocida: 3, datos });
    expect(await restaurar(id, 1, 2, idCambio)).toEqual(primera);
    expect(await leerLetra(id)).toMatchObject({ texto: 'primero\ntercero' });
    expect(await restaurar(id, 2, 2, idCambio)).toMatchObject({
      estado: 'rechazado',
      motivo: 'cambio_reutilizado',
    });
  });

  it('el reenvío responde igual aunque la versión ya no esté o la letra se haya eliminado', async () => {
    const id = await crearHistorial({ texto: 'primero' }, { texto: 'segundo' });
    const idCambio = randomUUID();
    const primera = await restaurar(id, 1, 2, idCambio);
    // Como si guardados posteriores la hubieran sacado del historial.
    await entorno.bd.delete(letraVersion).where(and(eq(letraVersion.letraId, id), eq(letraVersion.version, 1)));
    expect(await restaurar(id, 1, 2, idCambio)).toEqual(primera);
    await ana.enviar('letras', { id, versionConocida: 3, eliminado: true });
    expect(await restaurar(id, 1, 2, idCambio)).toEqual(primera);
  });

  it('conserva las correcciones de lo que no cambia y descarta las demás', async () => {
    const texto = 'casa vieja\nsol y mar\npasa la reja';
    const rango = (palabra: string, enTexto: string) => {
      const inicio = enTexto.indexOf(palabra);
      return { inicio, fin: inicio + palabra.length };
    };
    const nuevo = 'casa vieja\nsolitario bar de ayer\npasa la reja\notra línea';
    const id = await crearHistorial(
      { texto },
      {
        texto: nuevo,
        rimasManuales: [
          [rango('vieja', nuevo), rango('reja', nuevo)],
          [rango('casa', nuevo), rango('solitario', nuevo)],
        ],
        acentosForzados: [
          { ...rango('casa', nuevo), tonica: 0 },
          { ...rango('sol', nuevo), tonica: 0 },
          { ...rango('bar', nuevo), tonica: 0 },
        ],
      },
    );
    await restaurar(id, 1, 2);
    const restaurada = await leerLetra(id);
    expect(restaurada.texto).toBe(texto);
    // Lo que sigue a «reja» cambió, así que solo sobrevive lo anterior a «sol».
    expect(restaurada.acentosForzados).toEqual([{ ...rango('casa', texto), tonica: 0 }]);
    expect(restaurada.rimasManuales).toEqual([]);
  });

  it('las correcciones posteriores al cambio se corren con el texto', async () => {
    const texto = 'uno\ncasa vieja\npasa la reja';
    const nuevo = 'uno dos tres\ncasa vieja\npasa la reja';
    const id = await crearHistorial(
      { texto },
      {
        texto: nuevo,
        rimasManuales: [
          [
            { inicio: 18, fin: 23 },
            { inicio: 32, fin: 36 },
          ],
        ],
      },
    );
    await restaurar(id, 1, 2);
    const [rima = []] = (await leerLetra(id)).rimasManuales;
    expect(rima.map(({ inicio, fin }) => texto.slice(inicio, fin))).toEqual(['vieja', 'reja']);
  });

  it('valida el cuerpo', async () => {
    const id = await crearHistorial({});
    for (const cuerpo of [{}, { idCambio: 'x', versionConocida: 1 }, { idCambio: randomUUID() }]) {
      expect((await pedirRestauracion(id, 1, cuerpo)).status).toBe(400);
    }
    expect(await entorno.bd.$count(letraVersion, eq(letraVersion.letraId, id))).toBe(1);
  });
});
