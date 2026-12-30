import { randomUUID } from 'node:crypto';
import {
  CABECERA_DE_ENLACE,
  type Recurso,
  type RespuestaDeBusqueda,
  type RespuestaDeEnlaceNuevo,
  type RespuestaDeEstadisticas,
} from '@rhymelab/contratos';
import { and, eq, is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as esquema from '../src/bd/esquema';
import {
  AJUSTE_DE_PRUEBA,
  confirmar,
  crearEntorno,
  ID_DE_AJUSTES,
  letraDePrueba,
  libretaDePrueba,
  pedirSubida,
  pistaDePrueba,
  sesionDePrueba,
  subirArchivo,
  tomaDePrueba,
  type DatosPorRecurso,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

let entorno: Entorno;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());

interface Caso<R extends Recurso> {
  readonly recurso: R;
  readonly preparar: (
    usuario: UsuarioDePrueba,
    otro: UsuarioDePrueba,
  ) => Promise<{
    id: string;
    propios: DatosPorRecurso[R];
    ajenos: DatosPorRecurso[R];
  }>;
}

function probarAislamiento<R extends Recurso>({ recurso, preparar }: Caso<R>) {
  it(`${recurso}: otro usuario no lee, no modifica, no borra y no adopta`, async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    const { id, propios, ajenos } = await preparar(ana, beto);
    await ana.enviar(recurso, { id, versionConocida: 0, datos: propios });
    const deAna = await ana.traer(recurso);
    expect(deAna.registros).toMatchObject([{ id, version: 1, datos: propios }]);

    // Leer
    expect((await beto.traer(recurso)).registros).toEqual([]);
    const lectura = await beto.pedir(`/api/sincronizacion/${recurso}/${id}`);
    const inventado = await beto.pedir(`/api/sincronizacion/libretas/${randomUUID()}`);
    expect(lectura.status).toBe(404);
    expect(inventado.status).toBe(404);
    expect(await lectura.json()).toEqual(await inventado.json());

    // Modificar y borrar conociendo la versión exacta
    const modificacion = await beto.enviar(recurso, { id, versionConocida: 1, datos: ajenos });
    const borrado = await beto.enviar(recurso, { id, versionConocida: 1, eliminado: true });
    expect(modificacion.estado).toBe('inexistente');
    expect(borrado.estado).toBe('inexistente');
    expect((await beto.traer(recurso)).registros).toEqual([]);

    // Crear con el identificador ajeno: queda un registro propio, sin tocar el de Ana
    if (recurso !== 'letras') {
      const creacion = await beto.enviar(recurso, { id, versionConocida: 0, datos: ajenos });
      expect(creacion).toMatchObject({ estado: 'aplicado', version: 1 });
      expect((await beto.traer(recurso)).registros).toMatchObject([{ id, datos: ajenos }]);
    }

    expect(await ana.traer(recurso)).toEqual(deAna);
  });
}

describe('un usuario no puede leer ni modificar datos de otro', () => {
  probarAislamiento({
    recurso: 'libretas',
    preparar: () =>
      Promise.resolve({
        id: randomUUID(),
        propios: libretaDePrueba({
          pronunciaciones: [
            {
              palabra: 'gian',
              silabas: [{ fonemas: 'yan', nucleo: 'a', tonica: true, letras: 4 }],
            },
          ],
        }),
        ajenos: libretaDePrueba({ nombre: 'De Beto' }),
      }),
  });

  probarAislamiento({
    recurso: 'letras',
    preparar: async (ana) => {
      const libretaId = await ana.crearLibreta();
      return {
        id: randomUUID(),
        propios: letraDePrueba(libretaId, {
          rimasManuales: [
            [
              { inicio: 0, fin: 5 },
              { inicio: 13, fin: 20 },
            ],
          ],
          acentosForzados: [{ inicio: 0, fin: 5, tonica: 0 }],
        }),
        ajenos: letraDePrueba(libretaId, { texto: 'de Beto' }),
      };
    },
  });

  probarAislamiento({
    recurso: 'ajustes',
    preparar: () =>
      Promise.resolve({
        id: ID_DE_AJUSTES,
        propios: AJUSTE_DE_PRUEBA,
        ajenos: { ...AJUSTE_DE_PRUEBA, perfil: 'caribeno', alcanceVersos: 'todo' },
      }),
  });

  probarAislamiento({
    recurso: 'sesiones',
    preparar: () =>
      Promise.resolve({
        id: randomUUID(),
        propios: sesionDePrueba(),
        ajenos: sesionDePrueba({ modo: 'palabras', estimulos: ['de Beto'] }),
      }),
  });

  probarAislamiento({
    recurso: 'estimulos',
    preparar: () =>
      Promise.resolve({
        id: randomUUID(),
        propios: { modo: 'terminaciones', texto: '-ción' },
        ajenos: { modo: 'palabras', texto: 'de Beto' },
      }),
  });

  probarAislamiento({
    recurso: 'pistas',
    preparar: async (ana, beto) => ({
      id: randomUUID(),
      propios: pistaDePrueba(await subirArchivo(entorno, ana, 'pista')),
      ajenos: pistaDePrueba(await subirArchivo(entorno, beto, 'pista'), { nombre: 'De Beto' }),
    }),
  });

  probarAislamiento({
    recurso: 'tomas',
    preparar: async (ana, beto) => {
      const deBeto = await subirArchivo(entorno, beto, 'toma');
      return {
        id: randomUUID(),
        propios: tomaDePrueba(await ana.crearLetra(), await subirArchivo(entorno, ana, 'toma')),
        ajenos: tomaDePrueba(await beto.crearLetra(), deBeto, { desfase: 7 }),
      };
    },
  });

  it('archivo ajeno: no se puede confirmar, descargar ni borrar', async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    const pendiente = await pedirSubida(ana);
    entorno.almacenamiento.poner(pendiente.url, 'audio/mpeg', 1_000);
    const enUso = await subirArchivo(entorno, ana, 'pista');
    const pista = randomUUID();
    await ana.enviar('pistas', { id: pista, versionConocida: 0, datos: pistaDePrueba(enUso) });
    const objetos = new Map(entorno.almacenamiento.objetos);

    const pedir = async (id: string) => {
      const respuestas = [
        await confirmar(beto, id),
        await beto.pedir(`/api/biblioteca/archivos/${id}/descarga`),
      ];
      expect(respuestas.map(({ status }) => status)).toEqual([404, 404]);
      return Promise.all(respuestas.map((respuesta) => respuesta.json()));
    };
    const inventado = await pedir(randomUUID());
    expect(await pedir(pendiente.archivoId)).toEqual(inventado);
    expect(await pedir(enUso)).toEqual(inventado);
    await beto.enviar('pistas', { id: pista, versionConocida: 1, eliminado: true });

    expect(entorno.almacenamiento.objetos).toEqual(objetos);
    expect((await ana.pedir(`/api/biblioteca/archivos/${enUso}/descarga`)).status).toBe(200);
    expect((await confirmar(ana, pendiente.archivoId)).status).toBe(200);
  });

  /** Cada ruta sobre una letra: ante la de otro responde igual que ante una inventada. */
  const RUTAS_DE_LETRA = [
    ['listar versiones', 'GET', '/api/letras/:id/versiones', undefined],
    ['leer una versión', 'GET', '/api/letras/:id/versiones/1', undefined],
    [
      'restaurar una versión',
      'POST',
      '/api/letras/:id/versiones/1/restauracion',
      { idCambio: randomUUID(), versionConocida: 1 },
    ],
    ['compartir', 'POST', '/api/letras/:id/enlaces', {}],
    ['listar enlaces', 'GET', '/api/letras/:id/enlaces', undefined],
  ] as const;

  it.each(RUTAS_DE_LETRA)('letra ajena: no se puede %s', async (_nombre, metodo, ruta, cuerpo) => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    const letraDeAna = await ana.crearLetra();
    const antes = await ana.traer('letras');
    const pedir = (id: string) => beto.pedir(ruta.replace(':id', id), { metodo, cuerpo });

    const ajena = await pedir(letraDeAna);
    const inventada = await pedir(randomUUID());
    expect([ajena.status, inventada.status]).toEqual([404, 404]);
    expect(await ajena.json()).toEqual(await inventada.json());
    expect(await ana.traer('letras')).toEqual(antes);
    const enlaces = await entorno.bd.$count(
      esquema.enlaceCompartido,
      eq(esquema.enlaceCompartido.letraId, letraDeAna),
    );
    expect(enlaces).toBe(0);
  });

  it('enlace ajeno: no se puede revocar', async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    const creado = await ana.pedir(`/api/letras/${await ana.crearLetra()}/enlaces`, {
      metodo: 'POST',
      cuerpo: {},
    });
    const { enlace, token } = (await creado.json()) as RespuestaDeEnlaceNuevo;
    const respuesta = await beto.pedir(`/api/enlaces/${enlace.id}`, { metodo: 'DELETE' });
    expect(respuesta.status).toBe(404);
    const abierta = await entorno.pedir('/api/letra-compartida', {
      cabeceras: { [CABECERA_DE_ENLACE]: token },
    });
    expect(abierta.status).toBe(200);
  });

  it('búsqueda: no encuentra letras de otro', async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    const deAna = await ana.crearLetra({ texto: 'palabra irrepetible' });
    const buscar = async (persona: UsuarioDePrueba) => {
      const respuesta = await persona.pedir('/api/busqueda?texto=irrepetible');
      return ((await respuesta.json()) as RespuestaDeBusqueda).resultados.map(({ id }) => id);
    };
    expect(await buscar(ana)).toEqual([deAna]);
    expect(await buscar(beto)).toEqual([]);
  });

  it('estadísticas: no cuentan sesiones de otro', async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    await ana.enviar('sesiones', { id: randomUUID(), versionConocida: 0, datos: sesionDePrueba() });
    const contar = async (persona: UsuarioDePrueba) => {
      const respuesta = await persona.pedir('/api/estadisticas?zona=America/Lima');
      return ((await respuesta.json()) as RespuestaDeEstadisticas).sesiones;
    };
    expect([await contar(ana), await contar(beto)]).toEqual([1, 0]);
  });

  it('letras: no se puede guardar una letra en la libreta de otro', async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    const libretaDeAna = await ana.crearLibreta();
    const enviar = (libretaId: string) =>
      beto.enviar('letras', {
        id: randomUUID(),
        versionConocida: 0,
        datos: letraDePrueba(libretaId),
      });

    const [ajena, inventada] = [await enviar(libretaDeAna), await enviar(randomUUID())];
    expect(ajena).toMatchObject({ estado: 'rechazado', motivo: 'libreta_inexistente' });
    expect(inventada).toMatchObject({ estado: 'rechazado', motivo: 'libreta_inexistente' });
    expect((await beto.traer('letras')).registros).toEqual([]);
    expect((await ana.traer('letras')).registros).toEqual([]);
  });

  it('letras: la misma letra con el identificador de otra no la toca', async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    const id = randomUUID();
    const deAna = letraDePrueba(await ana.crearLibreta(), { texto: 'de Ana' });
    const deBeto = letraDePrueba(await beto.crearLibreta(), { texto: 'de Beto' });
    await ana.enviar('letras', { id, versionConocida: 0, datos: deAna });
    await beto.enviar('letras', { id, versionConocida: 0, datos: deBeto });

    expect((await ana.traer('letras')).registros).toMatchObject([{ id, version: 1, datos: deAna }]);
    expect((await beto.traer('letras')).registros).toMatchObject([
      { id, version: 1, datos: deBeto },
    ]);
    const versionesDeAna = await entorno.bd
      .select()
      .from(esquema.letraVersion)
      .where(and(eq(esquema.letraVersion.letraId, id), eq(esquema.letraVersion.usuarioId, ana.id)));
    expect(versionesDeAna.map(({ texto }) => texto)).toEqual(['de Ana']);
  });
});

describe('modelo', () => {
  /** `palabra_rima` es un diccionario común a todos: no guarda datos de nadie. */
  const SIN_DUENO = ['usuario', 'verificacion', 'limite_intentos', 'palabra_rima'];
  const tablas = Object.values(esquema).flatMap((valor: unknown) =>
    is(valor, PgTable) ? [getTableConfig(valor)] : [],
  );

  it('toda tabla con datos de una persona tiene dueño obligatorio', () => {
    const sinDueno = tablas
      .filter(({ columns }) => !columns.some((c) => c.name === 'usuario_id' && c.notNull))
      .map(({ name }) => name);
    expect(sinDueno.sort()).toEqual([...SIN_DUENO].sort());
  });

  it('borrar un usuario borra todo lo suyo y nada de otros', async () => {
    const ana = await entorno.registrar('Ana');
    const beto = await entorno.registrar('Beto');
    for (const persona of [ana, beto]) {
      const libretaId = await persona.crearLibreta();
      const otraLibreta = await persona.crearLibreta();
      const id = randomUUID();
      const datos = letraDePrueba(libretaId);
      await persona.enviar('letras', { id, versionConocida: 0, datos });
      const copia = await persona.enviar('letras', {
        id,
        versionConocida: 0,
        datos: { ...datos, libretaId: otraLibreta, texto: 'otra' },
      });
      expect(copia.estado).toBe('copia_en_conflicto');
    }

    await entorno.bd.delete(esquema.usuario).where(eq(esquema.usuario.id, ana.id));
    const letras = await entorno.bd.select().from(esquema.letra);
    expect(letras.filter(({ usuarioId }) => usuarioId === ana.id)).toEqual([]);
    expect(letras.filter(({ usuarioId }) => usuarioId === beto.id)).toHaveLength(2);
  });
});
