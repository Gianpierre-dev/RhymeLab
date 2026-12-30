import type { RespuestaDeBusqueda, ResultadoDeBusqueda } from '@rhymelab/contratos';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearFragmento } from '../src/busqueda/coincidencias';
import { ConsultaDeLetras, type Buscar, type EstadoDeBusqueda } from '../src/busqueda/consulta-de-letras';
import { buscarEnLetras, type LetraBuscable } from '../src/busqueda/en-local';
import { ErrorDeApi, FallaDeConexion } from '../src/red/cliente';

const LIBRETA_ID = '11111111-1111-4111-8111-111111111111';

function letra(id: string, titulo: string, texto: string, dia = 1): LetraBuscable {
  const actualizadoEn = `2026-12-${`${dia}`.padStart(2, '0')}T10:00:00.000Z`;
  return { id, actualizadoEn, datos: { libretaId: LIBRETA_ID, titulo, texto } };
}

const buscar = (letras: readonly LetraBuscable[], texto: string, desde = 0) =>
  buscarEnLetras(letras, texto, desde);
const ids = ({ resultados }: RespuestaDeBusqueda) => resultados.map(({ id }) => id);

describe('búsqueda en este dispositivo', () => {
  it('ignora tildes, mayúsculas y signos, pero conserva la ñ', () => {
    const letras = [letra('a', 'Uno', 'La CANCIÓN, del barrio'), letra('b', 'Dos', 'un año más')];
    expect(ids(buscar(letras, 'cancion'))).toEqual(['a']);
    expect(ids(buscar(letras, 'año'))).toEqual(['b']);
    expect(ids(buscar(letras, 'ano'))).toEqual([]);
  });

  it('exige todas las palabras, enteras, entre el título y el texto', () => {
    const letras = [letra('a', 'Fuego lento', 'calle y neón'), letra('b', 'Otra', 'calle sola')];
    expect(ids(buscar(letras, 'neon fuego'))).toEqual(['a']);
    expect(ids(buscar(letras, 'call'))).toEqual([]);
    expect(ids(buscar(letras, 'calle/fuego'))).toEqual(['a']);
  });

  it('solo signos no encuentra nada', () => {
    expect(ids(buscar([letra('a', 'Uno', 'algo')], '¡!...'))).toEqual([]);
  });

  it('primero la que más las repite; a igualdad, la más reciente', () => {
    const letras = [
      letra('vieja', 'x', 'fuego', 1),
      letra('nueva', 'x', 'fuego', 9),
      letra('repite', 'x', 'fuego y fuego', 1),
    ];
    expect(ids(buscar(letras, 'fuego'))).toEqual(['repite', 'nueva', 'vieja']);
  });

  it('reparte en páginas sin saltar ni repetir', () => {
    const letras = Array.from({ length: 45 }, (_, i) => letra(`${i}`.padStart(2, '0'), 'x', 'fuego'));
    const paginas = [0, 20, 40].map((desde) => buscar(letras, 'fuego', desde));
    expect(paginas.map(({ resultados }) => resultados.length)).toEqual([20, 20, 5]);
    expect(paginas.map(({ hayMas }) => hayMas)).toEqual([true, true, false]);
    expect(new Set(paginas.flatMap(ids)).size).toBe(45);
  });

  it('el fragmento es texto en trozos, con las palabras marcadas y sin interpretar HTML', () => {
    expect(crearFragmento('un <b>Fuego</b> lento', 'fuego')).toEqual([
      { texto: 'un <b>', resaltado: false },
      { texto: 'Fuego', resaltado: true },
      { texto: '</b> lento', resaltado: false },
    ]);
    const largo = crearFragmento(`${'palabra '.repeat(50)}fuego${' otra'.repeat(80)}`, 'fuego');
    expect(largo.map(({ texto }) => texto).join('').length).toBeLessThanOrEqual(200);
    expect(largo.some(({ texto, resaltado }) => resaltado && texto === 'fuego')).toBe(true);
  });
});

describe('ConsultaDeLetras', () => {
  let estado: EstadoDeBusqueda;
  const enServidor = vi.fn<Buscar>();
  const enLocal = vi.fn<Buscar>();
  let consulta: ConsultaDeLetras;

  const resultado = (id: string): ResultadoDeBusqueda => ({
    id,
    libretaId: LIBRETA_ID,
    titulo: id,
    actualizadoEn: '2026-12-29T10:00:00.000Z',
    fragmento: [],
  });
  const pagina = (nombres: readonly string[], hayMas = false): RespuestaDeBusqueda => ({
    resultados: nombres.map(resultado),
    hayMas,
  });
  const encontradas = () => (estado.fase === 'lista' ? estado.resultados.map(({ id }) => id) : null);
  const crear = (servidor: Buscar | null = enServidor) =>
    new ConsultaDeLetras({ enServidor: servidor, enLocal, alCambiar: (nuevo) => (estado = nuevo) });

  beforeEach(() => {
    vi.useFakeTimers();
    estado = { fase: 'inicio' };
    enServidor.mockReset().mockResolvedValue(pagina(['del servidor']));
    enLocal.mockReset().mockResolvedValue(pagina(['local']));
    consulta = crear();
  });
  afterEach(() => void vi.useRealTimers());

  it('espera a que se deje de escribir y consulta una vez, lo último', async () => {
    for (const texto of ['f', 'fu', 'fuego ']) {
      consulta.escribir(texto);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(enServidor).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(enServidor.mock.calls.map(([texto, desde]) => [texto, desde])).toEqual([['fuego', 0]]);
    expect(estado).toMatchObject({ fase: 'lista', texto: 'fuego', enEsteDispositivo: false });
  });

  it('cancela la consulta anterior, y su respuesta atrasada no pisa la nueva', async () => {
    let contestar: (respuesta: RespuestaDeBusqueda) => void = () => {};
    enServidor.mockImplementationOnce(() => new Promise((cumplir) => (contestar = cumplir)));
    consulta.escribir('luna');
    await vi.advanceTimersByTimeAsync(1_000);
    consulta.escribir('fuego');
    expect(enServidor.mock.calls[0]?.[2].aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    contestar(pagina(['atrasada']));
    await vi.advanceTimersByTimeAsync(0);
    expect(encontradas()).toEqual(['del servidor']);
  });

  it('borrar lo escrito vuelve al inicio sin consultar', async () => {
    consulta.escribir('fuego');
    consulta.escribir('   ');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(estado).toEqual({ fase: 'inicio' });
    expect(enServidor).not.toHaveBeenCalled();
  });

  it('pide la página siguiente desde lo ya recibido, sin repetir', async () => {
    enServidor
      .mockResolvedValueOnce(pagina(['a', 'b'], true))
      .mockResolvedValueOnce(pagina(['b', 'c']));
    consulta.escribir('fuego');
    await vi.advanceTimersByTimeAsync(1_000);
    const pedida = consulta.verMas();
    expect(estado).toMatchObject({ cargandoMas: true });
    await pedida;
    expect(enServidor.mock.calls.map(([, desde]) => desde)).toEqual([0, 2]);
    expect(encontradas()).toEqual(['a', 'b', 'c']);
    expect(estado).toMatchObject({ hayMas: false, cargandoMas: false });
  });

  it('si falla la página siguiente conserva lo que había y lo dice', async () => {
    enServidor
      .mockResolvedValueOnce(pagina(['a'], true))
      .mockRejectedValueOnce(new FallaDeConexion('Sin red'));
    consulta.escribir('fuego');
    await vi.advanceTimersByTimeAsync(1_000);
    await consulta.verMas();
    expect(encontradas()).toEqual(['a']);
    expect(estado).toMatchObject({ hayMas: true, cargandoMas: false });
    expect(estado.fase === 'lista' && estado.fallo).toContain('No hay conexión');
  });

  it('sin cuenta busca en este dispositivo', async () => {
    consulta = crear(null);
    consulta.escribir('fuego');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(encontradas()).toEqual(['local']);
    expect(estado).toMatchObject({ enEsteDispositivo: true });
  });

  it.each([
    ['sin conexión', new FallaDeConexion('Sin red')],
    ['con la sesión terminada', new ErrorDeApi(401, 'sin_sesion', 'Inicia sesión.')],
  ])('%s busca en este dispositivo, y sigue ahí en las páginas siguientes', async (_, falla) => {
    enServidor.mockRejectedValue(falla);
    enLocal.mockResolvedValueOnce(pagina(['uno'], true)).mockResolvedValueOnce(pagina(['dos']));
    consulta.escribir('fuego');
    await vi.advanceTimersByTimeAsync(1_000);
    await consulta.verMas();
    expect(encontradas()).toEqual(['uno', 'dos']);
    expect(enServidor).toHaveBeenCalledTimes(1);
  });

  it('otro error del servidor se muestra', async () => {
    enServidor.mockRejectedValue(new ErrorDeApi(429, 'demasiados_intentos', 'Espera.', [], 30));
    consulta.escribir('fuego');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(estado).toEqual({
      fase: 'error',
      motivo: 'Demasiados intentos. Vuelve a probar en 30 segundos.',
    });
  });
});
