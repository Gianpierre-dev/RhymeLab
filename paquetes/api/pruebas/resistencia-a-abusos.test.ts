import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq, is, sql } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as esquema from '../src/bd/esquema';
import {
  CONTRASENA,
  cookieDe,
  crearEntorno,
  ipNueva,
  letraDePrueba,
  libretaDePrueba,
  MINUTO,
  ORIGEN,
  pistaDePrueba,
  subirArchivo,
  tomaDePrueba,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

const INDICE = '<title>app</title>';
const SECRETO = 'fuera de la app';

let raiz: string;
let entorno: Entorno;
let ana: UsuarioDePrueba;
let beto: UsuarioDePrueba;
beforeAll(async () => {
  raiz =await mkdtemp(join(tmpdir(), 'rhymelab-verificacion-'));
  const app = join(raiz, 'app');
  await mkdir(join(app, 'assets'), { recursive: true });
  await writeFile(join(raiz, 'secreto.txt'), SECRETO);
  await writeFile(join(app, 'index.html'), INDICE);
  entorno = await crearEntorno({ directorioApp: app });
});
afterAll(async () => {
  await entorno.cerrar();
  await rm(raiz, { recursive: true });
});
beforeEach(async () => {
  ana = await entorno.registrar('Ana');
  beto = await entorno.registrar('Beto');
});

const ingresar = (email: string, contrasena: string, ip: string, cookie?: string) =>
  entorno.pedir('/api/ingreso', { metodo: 'POST', cuerpo: { email, contrasena }, ip, cookie });

describe('S2: aislamiento', () => {
  it('el idCambio, el copiaDe y los parámetros de otro usuario no alcanzan sus datos', async () => {
    const libretaDeAna = await ana.crearLibreta();
    const libretaDeBeto = await beto.crearLibreta();
    const idCambio = randomUUID();
    const deAna = randomUUID();
    await ana.enviar('letras', {
      idCambio,
      id: deAna,
      versionConocida: 0,
      datos: letraDePrueba(libretaDeAna, { texto: 'de Ana' }),
    });
    const antes = await ana.traer('letras');

    const id = randomUUID();
    const datos = letraDePrueba(libretaDeBeto, { texto: 'de Beto', copiaDe: deAna });
    const creado = await beto.enviar('letras', { idCambio, id, versionConocida: 0, datos });
    expect(creado).toMatchObject({ estado: 'aplicado', version: 1 });
    const editado = await beto.enviar('letras', { id, versionConocida: 1, datos });
    expect(editado.estado).toBe('aplicado');
    expect((await beto.traer('letras')).registros).toMatchObject([{ id, datos: { copiaDe: null } }]);

    // Mover una letra propia a la libreta ajena
    const movido = await beto.enviar('letras', {
      id,
      versionConocida: 2,
      datos: letraDePrueba(libretaDeAna),
    });
    expect(movido).toMatchObject({ estado: 'rechazado', motivo: 'libreta_inexistente' });

    for (const consulta of [`?usuarioId=${ana.id}`, `?usuario_id=${ana.id}&desde=0`]) {
      const { registros } = await beto.traer('letras', consulta);
      expect(registros.map((r) => r.id)).toEqual([id]);
    }
    expect(await ana.traer('letras')).toEqual(antes);
  });

  it('la base rechaza una letra que apunte a la libreta de otro', async () => {
    const libretaDeAna = await ana.crearLibreta();
    const ahora = new Date();
    const insercion = entorno.bd.insert(esquema.letra).values({
      usuarioId: beto.id,
      id: randomUUID(),
      libretaId: libretaDeAna,
      titulo: '',
      texto: '',
      version: 1,
      cambio: 999,
      creadoEn: ahora,
      actualizadoEn: ahora,
    });
    await expect(insercion).rejects.toThrow();
  });
});

describe('S2: sesión', () => {
  const rutas = ['/api', '/api/', '/api/sesion', '/api/sincronizacion/letras', '/api/x.js'];

  it('sin sesión, vencida o de un usuario borrado responde 401 y nunca la página', async () => {
    const vencida = await entorno.registrar();
    await entorno.bd
      .update(esquema.sesion)
      .set({ venceEn: new Date(Date.now() - 1000) })
      .where(eq(esquema.sesion.usuarioId, vencida.id));
    const borrado = await entorno.registrar();
    await entorno.bd.delete(esquema.usuario).where(eq(esquema.usuario.id, borrado.id));

    for (const cookie of [undefined, vencida.cookie, borrado.cookie, 'rhymelab.session_token=x.y']) {
      for (const ruta of rutas) {
        for (const metodo of ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH']) {
          const respuesta = await entorno.pedir(ruta, { metodo, cookie });
          expect(respuesta.status, `${metodo} ${ruta} ${cookie}`).toBe(401);
          expect(await respuesta.text()).not.toContain(INDICE);
        }
      }
    }
  });

  it('la firma de la cookie no se puede combinar con el token de otro', async () => {
    const [nombre = '', valorDeAna = ''] = ana.cookie.split('=');
    const [, valorDeBeto = ''] = beto.cookie.split('=');
    const [tokenDeBeto] = decodeURIComponent(valorDeBeto).split('.');
    const [, firmaDeAna] = decodeURIComponent(valorDeAna).split('.');
    const cookie = `${nombre}=${encodeURIComponent(`${tokenDeBeto}.${firmaDeAna}`)}`;
    expect((await entorno.pedir('/api/sesion', { cookie })).status).toBe(401);
  });

  it('ingresar con la cookie de otro abre una sesión nueva y propia', async () => {
    const respuesta = await ingresar(ana.email, CONTRASENA, ipNueva(), beto.cookie);
    const cookie = cookieDe(respuesta);
    expect(cookie).not.toBe(beto.cookie);
    expect(await (await entorno.pedir('/api/sesion', { cookie })).json()).toMatchObject({
      usuario: { id: ana.id },
    });
    expect(await (await beto.pedir('/api/sesion')).json()).toMatchObject({
      usuario: { id: beto.id },
    });
  });

  it('los errores de la API llevan CORS y no se guardan en caché', async () => {
    const respuesta = await entorno.pedir('/api/sesion');
    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.get('access-control-allow-origin')).toBe(ORIGEN);
    expect(respuesta.headers.get('cache-control')).toBe('no-store');
  });
});

describe('S2: CSRF', () => {
  it('rechaza escrituras sin Origin o con uno parecido, en todas las rutas y métodos', async () => {
    const origenes = [undefined, 'null', `${ORIGEN}.malo.test`, `${ORIGEN}/`, 'http://localhost'];
    const rutas = ['/api/registro', '/api/ingreso', '/api/salida', '/api/sincronizacion/letras'];
    for (const origen of origenes) {
      for (const ruta of rutas) {
        for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
          const headers = new Headers({ cookie: ana.cookie, 'content-type': 'text/plain' });
          if (origen !== undefined) headers.set('origin', origen);
          const respuesta = await entorno.app.request(ruta, { method, headers, body: '{}' });
          expect(respuesta.status, `${method} ${ruta} ${origen}`).toBe(403);
        }
      }
    }
    expect((await ana.pedir('/api/sesion')).status).toBe(200);
  });
});

describe('S5: límite de intentos', () => {
  it('no distingue una cuenta que existe de una que no', async () => {
    const respuestas: unknown[] = [];
    for (const email of [ana.email, `${randomUUID()}@prueba.test`]) {
      const ip = ipNueva();
      for (let i = 0; i < 10; i += 1) await ingresar(email, 'mala', ip);
      const bloqueada = await ingresar(email, 'mala', ip);
      respuestas.push([bloqueada.status, await bloqueada.json()]);
    }
    expect(respuestas[0]).toEqual(respuestas[1]);
  });

  it('el equivalente Unicode de un email no es otra forma de la misma cuenta', async () => {
    for (const email of ['\uFF41na@prueba.test', 'an\u0430@prueba.test', '\u212Aa@prueba.test']) {
      const { status } = await ingresar(email, 'mala', ipNueva());
      expect([400, 401]).toContain(status);
    }
  });

  it('un solo atacante no bloquea al dueño desde otra IP', async () => {
    const atacante = ipNueva();
    for (let i = 0; i < 60; i += 1) await ingresar(ana.email, 'mala', atacante);
    expect((await ingresar(ana.email, CONTRASENA, ipNueva())).status).toBe(200);
  });
});

describe('S3: sincronización', () => {
  it('dos ediciones simultáneas de la misma letra conservan los dos textos', async () => {
    const libretaId = await ana.crearLibreta();
    const id = randomUUID();
    await ana.enviar('letras', { id, versionConocida: 0, datos: letraDePrueba(libretaId) });
    const resultados = await Promise.all(
      ['uno', 'dos', 'tres'].map((texto) =>
        ana.enviar('letras', { id, versionConocida: 1, datos: letraDePrueba(libretaId, { texto }) }),
      ),
    );
    expect(resultados.map(({ estado }) => estado).sort()).toEqual([
      'aplicado',
      'copia_en_conflicto',
      'copia_en_conflicto',
    ]);
    const { registros } = await ana.traer('letras');
    const textos = registros.map((r) => (r.eliminado ? '' : r.datos.texto));
    expect(textos.sort()).toEqual(['dos', 'tres', 'uno']);
  });

  it('con escrituras entre páginas, el cliente termina con lo mismo que el servidor', async () => {
    const versiones = new Map<string, number>();
    const guardar = async (id: string) => {
      const versionConocida = versiones.get(id) ?? 0;
      const datos = libretaDePrueba({ nombre: `${id}-${versionConocida}` });
      await ana.enviar('libretas', { id, versionConocida, datos });
      versiones.set(id, versionConocida + 1);
    };
    const ids = Array.from({ length: 9 }, () => randomUUID());
    for (const id of ids) await guardar(id);

    const copia = new Map<string, number>();
    let cursor = 0;
    let hayMas = true;
    for (let paso = 0; hayMas && paso < 50; paso += 1) {
      const pagina = await ana.traer('libretas', `?desde=${cursor}&limite=2`);
      for (const { id, version } of pagina.registros) copia.set(id, version);
      ({ cursor, hayMas } = pagina);
      if (paso < 6) {
        await guardar(ids[(paso * 4) % ids.length] ?? randomUUID());
        await guardar(randomUUID());
      }
    }
    expect(copia).toEqual(versiones);
  });

  it('un cambio rechazado en medio del envío no arrastra a los demás ni cambia el orden', async () => {
    const libretaId = await ana.crearLibreta();
    const cambio = (destino: string) => ({
      idCambio: randomUUID(),
      id: randomUUID(),
      versionConocida: 0,
      eliminado: false,
      datos: letraDePrueba(destino),
    });
    const cambios = [cambio(libretaId), cambio(randomUUID()), cambio(libretaId)];
    const respuesta = await ana.enviarCrudo('letras', { cambios });
    const { resultados } = (await respuesta.json()) as {
      resultados: { id: string; estado: string }[];
    };
    expect(resultados.map(({ id }) => id)).toEqual(cambios.map(({ id }) => id));
    expect(resultados.map(({ estado }) => estado)).toEqual(['aplicado', 'rechazado', 'aplicado']);
  });

  it('no guarda una letra en una libreta eliminada', async () => {
    const libretaId = await ana.crearLibreta();
    await ana.enviar('libretas', { id: libretaId, versionConocida: 1, eliminado: true });
    const resultado = await ana.enviar('letras', {
      id: randomUUID(),
      versionConocida: 0,
      datos: letraDePrueba(libretaId),
    });
    expect(resultado).toMatchObject({ estado: 'rechazado', motivo: 'libreta_inexistente' });
    expect((await ana.traer('letras')).registros).toEqual([]);
  });
});

describe('S4: versiones', () => {
  it('borrar, recuperar y guardar seguido nunca deja dos versiones a menos de 5 minutos', async () => {
    const libretaId = await ana.crearLibreta();
    const id = randomUUID();
    let version = 0;
    const guardar = async () => {
      const datos = letraDePrueba(libretaId, { texto: `v${version}` });
      await ana.enviar('letras', { id, versionConocida: version, datos });
      version += 1;
    };
    await guardar();
    await ana.enviar('letras', { id, versionConocida: version, eliminado: true });
    version += 1;
    for (let minuto = 0; minuto < 22; minuto += 2) {
      await guardar();
      entorno.reloj.avanzar(2 * MINUTO);
    }

    const filas = await entorno.bd
      .select()
      .from(esquema.letraVersion)
      .where(eq(esquema.letraVersion.letraId, id))
      .orderBy(esquema.letraVersion.version);
    const fechas = filas.map(({ creadoEn }) => creadoEn.getTime());
    // Se guarda cada 2 minutos hasta el 20: la primera versión que cumple el mínimo es la del 6.
    expect(fechas.map((fecha) => (fecha - (fechas[0] ?? 0)) / MINUTO)).toEqual([0, 6, 12, 18]);
  });
});

describe('entradas', () => {
  const enviar = (body: string | ReadableStream<Uint8Array>) => {
    const headers = { origin: ORIGEN, cookie: ana.cookie, 'content-type': 'application/json' };
    const opciones = { method: 'POST', headers, body, duplex: 'half' as const };
    return entorno.app.request('/api/sincronizacion/letras', opciones);
  };

  it('corta un cuerpo enviado por partes, sin tamaño declarado', async () => {
    let partes = 0;
    const cuerpo = new ReadableStream<Uint8Array>({
      pull(control) {
        partes += 1;
        if (partes > 100) control.close();
        else control.enqueue(new Uint8Array(100_000).fill(32));
      },
    });
    expect((await enviar(cuerpo)).status).toBe(413);
    expect(partes).toBeLessThan(40);
  });

  it('un JSON muy anidado o con tipos equivocados responde 400', async () => {
    const anidado = `${'['.repeat(400_000)}${']'.repeat(400_000)}`;
    const cuerpos = [anidado, 'null', '[]', '{"cambios":{"length":1}}', '{"__proto__":{}}'];
    for (const cuerpo of cuerpos) expect((await enviar(cuerpo)).status).toBe(400);
  });

  it('un cuerpo con cientos de miles de cambios inválidos responde 400 (informa el tiempo)', async () => {
    const cuerpo = `{"cambios":[${Array(650_000).fill('{}').join(',')}]}`;
    const inicio = performance.now();
    const { status } = await enviar(cuerpo);
    const duracion = performance.now() - inicio;
    console.info(`650 000 cambios inválidos: ${status} en ${Math.round(duracion)} ms`);
    expect(status).toBe(400);
  });

  it('no interpreta SQL en los parámetros', async () => {
    const casos = [
      ["/api/sincronizacion/letras?desde=0'%20or%201=1--", 400],
      ["/api/sincronizacion/letras/1'%20or%20'1'='1", 404],
      ["/api/sincronizacion/letras;drop%20table%20letra", 404],
    ] as const;
    for (const [ruta, estado] of casos) expect((await ana.pedir(ruta)).status, ruta).toBe(estado);
  });
});

describe('S6: archivos', () => {
  it('no sale de la carpeta ni falla con rutas raras', async () => {
    const rutas = [
      '/assets/..%2f..%2fsecreto.txt',
      '/assets/..%5c..%5csecreto.txt',
      '/..%5csecreto.txt',
      '/%252e%252e/secreto.txt',
      '//../secreto.txt',
      '/C:/Windows/win.ini',
      '/C:%5CWindows%5Cwin.ini',
      '/%E0%A4%A',
      `/${'a'.repeat(5_000)}`,
    ];
    for (const ruta of rutas) {
      const respuesta = await entorno.app.request(`http://localhost${ruta}`);
      expect(respuesta.status, ruta).toBeLessThan(500);
      expect(await respuesta.text(), ruta).not.toMatch(/fuera de la app|\[fonts\]/);
    }
  });
});

describe('S1: migraciones', () => {
  it('la base migrada tiene las mismas columnas, claves y restricciones que Drizzle', async () => {
    const tablas = Object.values(esquema).flatMap((valor: unknown) =>
      is(valor, PgTable) ? [getTableConfig(valor)] : [],
    );
    const { rows: columnas } = await entorno.bd.execute<{ c: string }>(sql`
      select table_name || '.' || column_name || ':' || is_nullable as c
      from information_schema.columns where table_schema = 'public'`);
    const esperadas = tablas.flatMap(({ name, columns }) =>
      columns.map((c) => `${name}.${c.name}:${c.notNull ? 'NO' : 'YES'}`),
    );
    expect(columnas.map(({ c }) => c).sort()).toEqual(esperadas.sort());

    const { rows: restricciones } = await entorno.bd.execute<{ tipo: string; n: number }>(sql`
      select contype::text as tipo, count(*)::int as n from pg_constraint
      where connamespace = 'public'::regnamespace and contype in ('f', 'c') group by contype`);
    const total = (clave: 'foreignKeys' | 'checks') =>
      tablas.reduce((suma, tabla) => suma + tabla[clave].length, 0);
    expect(Object.fromEntries(restricciones.map(({ tipo, n }) => [tipo, n]))).toEqual({
      f: total('foreignKeys'),
      c: total('checks'),
    });

    const { rows: indices } = await entorno.bd.execute<{ nombre: string }>(
      sql`select indexname as nombre from pg_indexes where schemaname = 'public'`,
    );
    const nombres = indices.map(({ nombre }) => nombre);
    for (const { indexes } of tablas) {
      for (const { config } of indexes) expect(nombres).toContain(config.name);
    }
  });

  it('borrar un usuario no deja filas suyas en ninguna tabla', async () => {
    const libretaId = await ana.crearLibreta();
    const id = randomUUID();
    const datos = letraDePrueba(libretaId, {
      rimasManuales: [[{ inicio: 0, fin: 5 }, { inicio: 6, fin: 12 }]],
      acentosForzados: [{ inicio: 0, fin: 5, tonica: 0 }],
    });
    await ana.enviar('letras', { id, versionConocida: 0, datos });
    await ana.enviar('letras', { id, versionConocida: 0, datos });
    const dePista = await subirArchivo(entorno, ana, 'pista');
    await ana.enviar('pistas', { id, versionConocida: 0, datos: pistaDePrueba(dePista) });
    const deToma = await subirArchivo(entorno, ana, 'toma');
    await ana.enviar('tomas', { id, versionConocida: 0, datos: tomaDePrueba(id, deToma) });
    for (const tabla of [esquema.pista, esquema.toma]) {
      expect(await entorno.bd.$count(tabla, eq(tabla.usuarioId, ana.id))).toBe(1);
    }
    await entorno.bd.execute(sql`
      insert into enlace_compartido values (${ana.id}, ${id}, ${id}, ${id}, now())`);

    await entorno.bd.delete(esquema.usuario).where(eq(esquema.usuario.id, ana.id));
    const { rows } = await entorno.bd.execute<{ tabla: string }>(sql`
      select table_name as tabla from information_schema.columns
      where table_schema = 'public' and column_name = 'usuario_id'`);
    expect(rows.length).toBeGreaterThan(15);
    for (const { tabla } of rows) {
      const { rows: restos } = await entorno.bd.execute(
        sql`select 1 from ${sql.identifier(tabla)} where usuario_id = ${ana.id}`,
      );
      expect(restos, tabla).toEqual([]);
    }
  });
});
