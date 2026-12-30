import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { esquemaDatosDeSesion } from '@rhymelab/contratos';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearFragmento as fragmentoDelServidor } from '../../../api/src/busqueda/fragmento';
import { normalizar } from '../../../api/src/busqueda/normalizar';
import { calcularRachas } from '../../../api/src/estadisticas/racha';
import { sanearSesion } from '../../src/almacen/sesion-admisible';
import { crearFragmento } from '../../src/busqueda/coincidencias';
import { buscarEnLetras } from '../../src/busqueda/en-local';
import { recogerToken, urlDeEnlace } from '../../src/compartir/enlace';
import { calcularEstadisticas } from '../../src/entrenador/estadisticas';
import { Rotacion, unirBanco } from '../../src/entrenador/rotacion';
import { validarCon } from '../../src/logica/validar';

function crearAzar(semilla: number): (tope: number) => number {
  let estado = semilla;
  return (tope) => {
    estado = (Math.imul(estado, 1_103_515_245) + 12_345) & 0x7fffffff;
    return (estado >>> 8) % tope;
  };
}

describe('estadísticas', () => {
  it.each(['America/Lima', 'America/Santiago', 'Europe/Madrid', 'Pacific/Apia', 'Asia/Kolkata', 'UTC'])(
    'las rachas son las del servidor en %s',
    (zona) => {
      const azar = crearAzar(7);
      for (let vuelta = 0; vuelta < 150; vuelta += 1) {
        const ahora = new Date(Date.UTC(2026, azar(12), 1 + azar(28), azar(24), azar(60)));
        const sesiones = Array.from({ length: azar(30) }, () => ({
          iniciadaEn: new Date(ahora.getTime() - (azar(1_000) - 40) * 3_600_000).toISOString(),
          duracionSegundos: azar(5_000),
        }));
        const { rachaActual, mejorRacha } = calcularEstadisticas(sesiones, ahora, zona);
        const fechas = sesiones.map(({ iniciadaEn }) => new Date(iniciadaEn));
        expect({ rachaActual, mejorRacha }).toEqual(calcularRachas(fechas, ahora, zona));
      }
    },
  );

  it('una sesión saneada siempre la admite el servidor', () => {
    const azar = crearAzar(3);
    for (let vuelta = 0; vuelta < 400; vuelta += 1) {
      const inicio = Date.UTC(2026, 5, 1) + azar(1_000_000);
      const saneada = sanearSesion({
        modo: 'palabras',
        intervalo: { unidad: 'compases', cada: 1 + azar(50_000) },
        iniciadaEn: new Date(inicio).toISOString(),
        finalizadaEn: new Date(inicio + (azar(2_000_000) - 500_000) * 1_000 + azar(1_000)).toISOString(),
        duracionSegundos: azar(2_000_000),
        estimulos: Array.from({ length: azar(6_000) }, () => 'a'.repeat(1 + azar(120))),
      });
      expect(validarCon(esquemaDatosDeSesion)(saneada)).toMatchObject({ valido: true });
    }
  });
});

describe('rotación con estímulos propios', () => {
  it('no repite hasta agotar el banco, aunque el banco cambie a mitad de vuelta', () => {
    for (let semilla = 1; semilla <= 200; semilla += 1) {
      const azar = crearAzar(semilla);
      let propios = ['p1', 'p2'];
      const base = ['a', 'b', 'c', 'd', 'e'];
      const rotacion = new Rotacion(unirBanco(base, propios), semilla);
      let vistos = new Set<string>();
      for (let paso = 0; paso < 80; paso += 1) {
        if (azar(6) === 0) {
          propios = Array.from({ length: azar(4) }, (_, i) => `p${i + azar(4)}`);
          rotacion.cambiarBanco(unirBanco(base, propios));
        }
        const banco = unirBanco(base, propios);
        const sale = rotacion.ver(0);
        rotacion.avanzar(1);
        expect(banco).toContain(sale);
        if (vistos.has(sale)) {
          expect(banco.filter((uno) => !vistos.has(uno))).toEqual([]);
          vistos = new Set();
        }
        vistos.add(sale);
      }
    }
  });
});

describe('búsqueda', () => {
  const PIEZAS = [
    ...['sol', 'SOL', 'canción', 'cancion', 'año', 'ano', 'Ñandú', 'x²', 'İstanbul', 'straße', 'ﬁn', '😀', '👨‍👩‍👧'],
    ...['e\u0301l', 'n\u0303u', 'q\u0301', '10', '1e5', '3.5', 'a_b', "pa'lante", 'pa’lante', '«sol»', '—', '…', '¿', 'q\u0301sol'],
    ...['٣', 'ª', 'ДОМ', 'http://a.b/c', 'yo@tu.pe', '<b>', '\n', ' ', '   '],
  ];
  const textoAlAzar = (azar: (tope: number) => number, largo: number) =>
    Array.from({ length: largo }, () => `${PIEZAS[azar(PIEZAS.length)]}${azar(4) > 0 ? ' ' : ''}`).join('');

  it('el fragmento es el mismo que arma el servidor', () => {
    const distintos: unknown[] = [];
    for (let semilla = 1; semilla <= 3_000; semilla += 1) {
      const azar = crearAzar(semilla);
      const [texto, consulta] = [textoAlAzar(azar, azar(120)), textoAlAzar(azar, 1 + azar(3))];
      const [aqui, alla] = [crearFragmento(texto, consulta), fragmentoDelServidor(texto, consulta)];
      if (JSON.stringify(aqui) !== JSON.stringify(alla)) distintos.push({ texto, consulta, aqui, alla });
    }
    expect(distintos.slice(0, 1)).toEqual([]);
  });

  describe('contra PostgreSQL', () => {
    interface Pg {
      query(sql: string, valores: unknown[]): Promise<{ rows: { encontrada: boolean }[] }>;
      close(): Promise<void>;
    }
    let pg: Pg;

    beforeAll(async () => {
      const deLaApi = createRequire(new URL('../../../api/package.json', import.meta.url));
      const ruta = deLaApi.resolve('@electric-sql/pglite');
      const modulo = (await import(pathToFileURL(ruta).href)) as {
        PGlite: { create(): Promise<Pg> };
      };
      pg = await modulo.PGlite.create();
    }, 60_000);
    afterAll(() => pg.close());

    it.each([
      ['canción', 'cancion'],
      ['pa’lante', 'lante'],
      ['«sol»', 'sol'],
      ['sol…luna', 'luna'],
      ['sol—luna', 'luna'],
      ['mi 1er verso', '1er'],
      ['son 10mil', '10mil'],
      ['1e5 veces', '1e5'],
      ['1e5 veces', '1e05'],
      ['007 al mando', '007'],
      ['007 al mando', '7'],
      ['metro x² ya', 'x²'],
      ['metro x² ya', 'x'],
      ['el 1º aquí', '1º'],
      ['sol😀luna', 'luna'],
      ['q\u0301sol brilla', 'q\u0301sol'],
      ['q\u0301sol brilla', 'sol'],
      ['İstanbul', 'istanbul'],
      ['straße', 'straße'],
      ['ДОМ', 'дом'],
      ['٣ días', '٣'],
      ['sol\u200bluna', 'luna'],
      ['sol\u00a0luna', 'luna'],
      ['sol\u00adluna', 'solluna'],
    ])('en «%s», «%s» se encuentra igual aquí que en la cuenta', async (texto, consulta) => {
      const letra = {
        id: 'x',
        actualizadoEn: '2026-12-29T00:00:00Z',
        datos: { libretaId: 'l', titulo: '', texto },
      };
      const aqui = buscarEnLetras([letra], consulta, 0).resultados.length > 0;
      const { rows } = await pg.query(
        `select to_tsvector('simple', $1) @@ plainto_tsquery('simple', $2) as encontrada`,
        [normalizar(texto), normalizar(consulta)],
      );
      expect(aqui).toBe(rows[0]?.encontrada);
    });
  });
});

describe('enlace público', () => {
  const token = 'Ab_-'.repeat(10) + 'xyz';

  it('el token solo va en el fragmento', () => {
    const url = new URL(urlDeEnlace('https://rhymelab.prueba', token));
    expect(url.pathname + url.search).not.toContain(token);
    expect(recogerToken(url.hash, null)).toBe(token);
  });

  it.each([
    ['#', null],
    ['', null],
    ['#../../api/salida', null],
    [`#${token}/../../otra`, null],
    [`#${token}?x=1`, null],
    [`#${token}\n`, null],
    [`#${token}%2F`, null],
    ['#<img src=x onerror=alert(1)>', null],
    [`#${'a'.repeat(201)}`, null],
  ])('rechaza %j', (fragmento, esperado) => {
    expect(recogerToken(fragmento, null)).toBe(esperado);
  });

  it('no acepta cualquier cosa del historial', () => {
    for (const entrada of [null, 1, token, { token: 1 }, { token: '../x' }, { token: [token] }]) {
      expect(recogerToken('', entrada)).toBeNull();
    }
  });
});
