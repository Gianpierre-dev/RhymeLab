import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { esquemaDatosDeLibreta, LIMITES } from '@rhymelab/contratos';
import { sql } from 'drizzle-orm';
import * as v from 'valibot';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sesion, usuario as tablaDeUsuarios } from '../src/bd/esquema';
import { registrarFallo } from '../src/http/registro-de-fallos';
import {
  CONTRASENA,
  crearEntorno,
  letraDePrueba,
  type Entorno,
  type UsuarioDePrueba,
} from './ayudas';

/* Regresiones: el servidor no confirma lo que no guardó, no revela secretos y no falla ante entradas raras. */

let entorno: Entorno;
let ana: UsuarioDePrueba;
beforeAll(async () => {
  entorno = await crearEntorno();
});
afterAll(() => entorno.cerrar());
beforeEach(async () => {
  ana = await entorno.registrar();
});

describe('S3: el mismo idCambio con otro contenido', () => {
  it('no confirma como aplicado un texto que no guardó', async () => {
    const libretaId = await ana.crearLibreta();
    const id = randomUUID();
    const idCambio = randomUUID();
    const enviar = (texto: string) =>
      ana.enviar('letras', {
        idCambio,
        id,
        versionConocida: 0,
        datos: letraDePrueba(libretaId, { texto }),
      });
    await enviar('primer verso');
    const segundo = await enviar('primer verso\nsegundo verso');

    const { registros } = await ana.traer('letras');
    const textos = registros.map((r) => (r.eliminado ? '' : r.datos.texto));
    const guardado = textos.includes('primer verso\nsegundo verso');
    expect({ guardado, confirmado: segundo.estado === 'aplicado' }).not.toEqual({
      guardado: false,
      confirmado: true,
    });
  });

  it('no confirma como aplicado un borrado que no hizo', async () => {
    const id = randomUUID();
    const idCambio = randomUUID();
    const datos = { nombre: 'Jerga', pronunciaciones: [] };
    await ana.enviar('libretas', { idCambio, id, versionConocida: 0, datos });
    const borrado = await ana.enviar('libretas', {
      idCambio,
      id,
      versionConocida: 1,
      eliminado: true,
    });
    const { registros } = await ana.traer('libretas');
    const eliminado = registros[0]?.eliminado;
    expect({ eliminado, confirmado: borrado.estado === 'aplicado' }).not.toEqual({
      eliminado: false,
      confirmado: true,
    });
    expect(borrado).toEqual({ idCambio, id, estado: 'rechazado', motivo: 'cambio_reutilizado' });
  });

  it('rechaza el contenido distinto sin tocar nada y sigue reconociendo el original', async () => {
    const libretaId = await ana.crearLibreta();
    const original = {
      idCambio: randomUUID(),
      id: randomUUID(),
      versionConocida: 0,
      datos: letraDePrueba(libretaId, { texto: 'original' }),
    };
    const primero = await ana.enviar('letras', original);
    const antes = await ana.traer('letras');
    const variantes = [
      { ...original, datos: { ...original.datos, texto: 'otro' } },
      { ...original, datos: { ...original.datos, acentosForzados: [{ inicio: 0, fin: 3, tonica: 0 }] } },
      { ...original, versionConocida: 1 },
    ];
    for (const variante of variantes) {
      expect(await ana.enviar('letras', variante)).toMatchObject({
        estado: 'rechazado',
        motivo: 'cambio_reutilizado',
      });
    }
    // El orden de los campos no cambia el contenido.
    const { titulo, texto, ...resto } = original.datos;
    expect(await ana.enviar('letras', { ...original, datos: { ...resto, texto, titulo } })).toEqual(
      primero,
    );
    expect(await ana.traer('letras')).toEqual(antes);
  });
});

describe('S6: los límites de los contratos caben en la petición', () => {
  it('una libreta que cumple el contrato se puede sincronizar', async () => {
    const datos = {
      nombre: 'Diccionario',
      pronunciaciones: Array.from({ length: LIMITES.palabrasPorLibreta }, (_, i) => ({
        palabra: `palabra${i}`,
        silabas: Array.from({ length: LIMITES.silabasPorPalabra }, () => ({
          fonemas: 'pa',
          nucleo: 'a' as const,
          tonica: false,
          letras: 2,
        })),
      })),
    };
    expect(v.is(esquemaDatosDeLibreta, datos)).toBe(true);
    const respuesta = await ana.enviarCrudo('libretas', {
      cambios: [
        { idCambio: randomUUID(), id: randomUUID(), versionConocida: 0, eliminado: false, datos },
      ],
    });
    expect(respuesta.status).toBe(200);
  });
});

describe('secretos en los registros', () => {
  it('un fallo al leer la sesión no escribe su token', async () => {
    const roto = await crearEntorno();
    const usuario = await roto.registrar();
    const [fila] = await roto.bd.select().from(sesion);
    const token = fila?.token ?? '';
    expect(token).not.toBe('');
    await roto.bd.execute(sql`alter table sesion drop column agente`);

    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const respuesta = await usuario.pedir('/api/sesion');
    // `inspect` da el texto que `console.error` escribe de verdad, con las causas anidadas.
    const escrito = espia.mock.calls.flat().map((valor) => inspect(valor)).join('\n');
    espia.mockRestore();
    await roto.cerrar();
    expect(respuesta.status).toBe(500);
    expect(escrito.includes(token)).toBe(false);
    // Sigue sirviendo para diagnosticar.
    expect(escrito).toContain('GET /api/sesion');
    expect(escrito).toContain('agente');
  });

  it('sanea todas las causas de un error, también si se repiten en círculo', () => {
    const token = 'Zk3vQ9xLr7TbWm2NpYs8HcJd5FgAeUi4';
    const raiz = Object.assign(new Error(`invalid input syntax for type uuid: "verso privado"`), {
      code: '22P02',
      detail: 'Key (email)=(ana@prueba.test)',
      parameters: ['verso privado'],
    });
    const medio = new Error(`Failed query: select 1\nparams: ${token},verso privado`, { cause: raiz });
    const fuera = new Error(`Falló la sesión ${token} de ana@prueba.test`, { cause: medio });
    raiz.cause = fuera;

    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    registrarFallo(fuera, 'GET /api/sesion\nlínea inventada');
    const escrito = espia.mock.calls.flat().map((valor) => inspect(valor)).join('\n');
    espia.mockRestore();
    expect(escrito).toContain('Falló la sesión');
    expect(escrito).toContain('22P02');
    for (const secreto of [token, 'verso privado', 'ana@prueba.test', '\\nlínea inventada']) {
      expect(escrito).not.toContain(secreto);
    }
  });
});

describe('saneado de textos largos', () => {
  const LARGO = 200_000;
  const SECRETO = 'Zk3vQ9xLr7TbWm2NpYs8HcJd5FgAeUi4';

  function registrar(mensaje: string, peticion = 'GET /api/sesion') {
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error(mensaje);
    const inicio = performance.now();
    registrarFallo(error, peticion);
    const duracion = performance.now() - inicio;
    const escrito = espia.mock.calls.flat().map(String).join('\n');
    espia.mockRestore();
    return { duracion, escrito };
  }

  it.each([
    ['letras sin fin', 'a'],
    ['dígitos sin fin', '1'],
    ['guiones', '-'],
    ['arrobas', 'a@'],
    ['puntos', 'a.'],
    ['casi parámetros', 'params '],
    ['casi una pila', '\n    at :1'],
    ['tokens', `${SECRETO} `],
    ['emails', 'ana@prueba.test '],
  ])('%s: tarda pocos milisegundos y no deja secretos', (_nombre, trozo) => {
    const relleno = trozo.repeat(Math.ceil(LARGO / trozo.length));
    for (const mensaje of [relleno, `Falló ${SECRETO} de ana@prueba.test ${relleno}`]) {
      const { duracion, escrito } = registrar(mensaje, `GET /${relleno}`);
      expect(duracion).toBeLessThan(50);
      expect(escrito).not.toMatch(/Zk3v|ana@|prueba\.test/);
      expect(escrito.length).toBeLessThan(5_000);
    }
  });

  it('un secreto partido por el recorte tampoco se escribe', () => {
    // Los tokens se acortan al ocultarlos, así que el punto de corte queda a la vista.
    for (let corrimiento = 0; corrimiento < 33; corrimiento += 1) {
      const mensaje = `${'x'.repeat(corrimiento)} ${`${SECRETO} `.repeat(200)}`;
      expect(registrar(mensaje).escrito).not.toContain('Zk3');
      const conEmails = `${'x'.repeat(corrimiento)} ${`${'q'.repeat(60)}@prueba.test `.repeat(200)}`;
      expect(registrar(conEmails).escrito).not.toContain('qq');
    }
  });

  it('conserva la ruta y los nombres de la base, y oculta los identificadores', () => {
    const id = randomUUID();
    const { escrito } = registrar(
      'violates foreign key constraint "pronunciacion_silaba_palabra_fk"\n    at verso:1:1',
      `GET /api/sincronizacion/letras/${id}`,
    );
    expect(escrito).toContain('GET /api/sincronizacion/letras/[oculto]');
    expect(escrito).toContain('pronunciacion_silaba_palabra_fk');
    expect(escrito).not.toContain(id);
    // Una línea del mensaje no se hace pasar por la pila.
    expect(escrito.split('\n')).not.toContain('    at verso:1:1');
    expect(escrito).toMatch(/\n\s+at .*integridad-y-secretos/);
  });
});

describe('S6: rutas de archivos con un carácter nulo', () => {
  it.each(['/%00', '/a%00.js', '/assets/%00'])('%s no es un fallo del servidor', async (ruta) => {
    const conArchivos = await crearEntorno({ directorioApp: 'carpeta-que-no-existe' });
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const respuesta = await conArchivos.app.request(`http://localhost${ruta}`);
    espia.mockRestore();
    await conArchivos.cerrar();
    expect(respuesta.status).toBe(404);
  });
});

describe('S5: carrera en el registro', () => {
  /*
   * PGlite atiende una transacción por vez, así que la carrera no se puede dar.
   * El disparador produce el mismo error que Postgres da al segundo de dos
   * registros simultáneos: la búsqueda no encontró el email y la inserción choca.
   */
  it('perder la carrera por un email responde 409 y no 500', async () => {
    const otro = await crearEntorno();
    await otro.bd.execute(sql`
      create function chocar() returns trigger language plpgsql as $$
      begin
        raise unique_violation using constraint = 'usuario_email_unique';
      end $$`);
    await otro.bd.execute(
      sql`create trigger chocar before insert on usuario for each row execute function chocar()`,
    );
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const respuesta = await otro.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Ana', email: 'ana@prueba.test', contrasena: CONTRASENA },
    });
    espia.mockRestore();
    await otro.cerrar();
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({ error: { codigo: 'email_registrado' } });
  });

  it('cualquier otro fallo al crear la cuenta sigue siendo 500 y registra su causa', async () => {
    const otro = await crearEntorno();
    await otro.bd.execute(sql`alter table usuario add column obligatoria text not null`);
    const espia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const respuesta = await otro.pedir('/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: 'Ana', email: 'ana@prueba.test', contrasena: CONTRASENA },
    });
    const escrito = espia.mock.calls.flat().map((valor) => inspect(valor)).join('\n');
    espia.mockRestore();
    expect(respuesta.status).toBe(500);
    expect(escrito).toContain('obligatoria');
    expect(escrito).not.toContain('ana@prueba.test');
    expect(await otro.bd.$count(tablaDeUsuarios)).toBe(0);
    await otro.cerrar();
  });
});

describe('S5: IP detrás de un proxy que agrega a X-Forwarded-For', () => {
  it('el prefijo que inventa el cliente no le da un límite nuevo', async () => {
    const conProxy = await crearEntorno({ cabeceraIp: 'x-forwarded-for' });
    const estados: number[] = [];
    for (let i = 0; i < 31; i += 1) {
      const respuesta = await conProxy.pedir('/api/ingreso', {
        metodo: 'POST',
        cuerpo: { email: `v${i}@prueba.test`, contrasena: 'mala' },
        cabeceras: { 'x-forwarded-for': `1.2.3.${i}, 203.0.113.7` },
      });
      estados.push(respuesta.status);
    }
    await conProxy.cerrar();
    expect(estados.at(-1)).toBe(429);
  });
});
