import { randomUUID } from 'node:crypto';
import type { RespuestaDeBusqueda } from '@rhymelab/contratos';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearFragmento } from '../../src/busqueda/fragmento';
import { crearEntorno, letraDePrueba, MINUTO, type Entorno, type UsuarioDePrueba } from '../ayudas';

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

const pedir = (parametros: Record<string, string>, quien = ana) =>
  quien.pedir(`/api/busqueda?${new URLSearchParams(parametros).toString()}`);

async function buscar(texto: string, quien = ana) {
  const respuesta = await pedir({ texto }, quien);
  expect(respuesta.status, JSON.stringify(texto)).toBe(200);
  return ((await respuesta.json()) as RespuestaDeBusqueda).resultados;
}

describe('entradas hostiles', () => {
  const HOSTILES = [
    "'",
    '"',
    "''; select 1; --",
    ":* & | ! <-> ( )",
    'secre:*',
    'secreto | nada',
    '!nada',
    'secre%',
    '_ecreto',
    '\\',
    '\\0',
    "\\' or true --",
    '\u0001\u001f',
    '\u200b\u202e\ufeff',
    '𝕊𝕖𝕔𝕣𝕖𝕥𝕠',
    'İ'.repeat(200),
    'ﷺ'.repeat(200),
    '👩‍👩‍👧'.repeat(20),
    'e\u0301'.repeat(100),
    'a-'.repeat(100),
    'http://a.b/c?d=e&f',
    '<script>',
    '$1 $2 ${x}',
    '1e999999999999999999999999999999999999999999999999999',
  ];

  it('ninguna da 500, ni encuentra lo ajeno, ni actúa como operador', async () => {
    const beto = await entorno.registrar('Beto');
    await beto.crearLetra({ titulo: 'secreto', texto: 'secreto de Beto' });
    await ana.crearLetra({ libretaId, texto: 'secreto de Ana' });
    for (const texto of HOSTILES) {
      expect((await buscar(texto)).length, JSON.stringify(texto)).toBe(0);
    }
    expect(await buscar('secreto')).toHaveLength(1);
  });

  it('un sustituto suelto o un nulo en la URL no llegan a la base', async () => {
    for (const cruda of ['%00', 'a%00b', '%ED%A0%80', '%FF', '%', '%E0%A4%A']) {
      const { status } = await ana.pedir(`/api/busqueda?texto=${cruda}`);
      expect([200, 400], cruda).toContain(status);
    }
  });

  it.each<Record<string, string>>([
    { desde: '1e3' },
    { desde: '' },
    { desde: ' 1' },
    { limite: '1.5' },
    { limite: '-1' },
    { limite: '999999999999999999' },
  ])('rechaza la página %j', async (pagina) => {
    expect((await pedir({ texto: 'a', ...pagina })).status).toBe(400);
  });

  it('guarda e indexa letras patológicas de 50 000 caracteres', async () => {
    const unicas = Array.from({ length: 9_000 }, (_, i) => i.toString(36).padStart(4, 'q'));
    const casos = [
      unicas.join(' '),
      '한글-'.repeat(16_000),
      Array.from({ length: 7_000 }, (_, i) => `a${i}.b/c`).join(' ').slice(0, 50_000),
      'a@b.co '.repeat(7_000),
      `${'<'.repeat(25_000)}${'&'.repeat(25_000)}`,
    ];
    for (const texto of casos) {
      const datos = letraDePrueba(libretaId, { texto });
      const resultado = await ana.enviar('letras', { id: randomUUID(), versionConocida: 0, datos });
      expect(resultado.estado).toBe('aplicado');
    }
  });
});

describe('palabras pegadas a signos', () => {
  /** Texto de una letra y una palabra completa que contiene. */
  it.each([
    ['¡fuego!', 'fuego'],
    ['¿fuego?', 'fuego'],
    ['«fuego»', 'fuego'],
    ['—fuego—', 'fuego'],
    ['“fuego”', 'fuego'],
    ['fuego…', 'fuego'],
    ['fuego,calle', 'calle'],
    ['fuego-calle', 'calle'],
    ['(fuego)', 'fuego'],
    ['#fuego', 'fuego'],
    ['@fuego', 'fuego'],
    ['fuego🔥calle', 'calle'],
    ["fuego'calle", 'calle'],
    ['verso uno\nfuego', 'fuego'],
    ['calle/fuego', 'fuego'],
    ['calle/fuego', 'calle'],
    ['calle / fuego', 'fuego'],
    ['calle.fuego', 'fuego'],
    ['calle...fuego', 'fuego'],
    ['calle_fuego', 'calle'],
    ['/fuego/', 'fuego'],
    ['<fuego>', 'fuego'],
    ['&fuego;', 'fuego'],
    ['<coro uno dos\nfuego en la calle\ntres> cuatro', 'fuego'],
  ])('en «%s» encuentra «%s»', async (texto, palabra) => {
    const id = await ana.crearLetra({ libretaId, titulo: '', texto });
    expect((await buscar(palabra)).map((resultado) => resultado.id)).toEqual([id]);
  });
});

describe('el índice sigue a la letra', () => {
  it('al editar, eliminar, recuperar y restaurar una versión', async () => {
    const id = randomUUID();
    const enviar = (versionConocida: number, texto: string) =>
      ana.enviar('letras', { id, versionConocida, datos: letraDePrueba(libretaId, { texto }) });
    const estado = async () => [
      (await buscar('amanecer')).length,
      (await buscar('tormenta')).length,
    ];
    await enviar(0, 'amanecer');
    expect(await estado()).toEqual([1, 0]);
    entorno.reloj.avanzar(10 * MINUTO);
    await enviar(1, 'tormenta');
    expect(await estado()).toEqual([0, 1]);
    await ana.pedir(`/api/letras/${id}/versiones/1/restauracion`, {
      metodo: 'POST',
      cuerpo: { idCambio: randomUUID(), versionConocida: 2 },
    });
    expect(await estado()).toEqual([1, 0]);
    await ana.enviar('letras', { id, versionConocida: 3, eliminado: true });
    expect(await estado()).toEqual([0, 0]);
    await enviar(4, 'tormenta');
    expect(await estado()).toEqual([0, 1]);
    await ana.enviar('libretas', { id: libretaId, versionConocida: 1, eliminado: true });
    expect(await estado()).toEqual([0, 0]);
  });
});

describe('fragmento', () => {
  it('siempre es un trozo literal y seguido del texto, sin emojis partidos', () => {
    const piezas = ['sol', 'Sól', ' ', '\n', '🎤', '-', 'ñandú', 'e\u0301', 'x'.repeat(250), '<b>', 'İ'];
    let semilla = 7;
    const azar = (n: number) => {
      semilla = (semilla * 1_103_515_245 + 12_345) % 2_147_483_648;
      return semilla % n;
    };
    for (let i = 0; i < 3_000; i += 1) {
      const texto = Array.from({ length: azar(120) }, () => piezas[azar(piezas.length)]).join('');
      const trozos = crearFragmento(texto, 'sol ñandu');
      const unido = trozos.map((trozo) => trozo.texto).join('');
      expect(texto).toContain(unido);
      expect(unido).not.toMatch(/\p{Surrogate}/u);
      expect(unido.length).toBeLessThanOrEqual(200);
      if (texto !== '') expect(unido).not.toBe('');
    }
  });
});
