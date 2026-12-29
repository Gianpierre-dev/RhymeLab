import { PERFILES } from '@rhymelab/motor';
import { describe, expect, it } from 'vitest';
import { AJUSTES_INICIALES, opcionesDeAnalisis } from '../src/logica/ajustes';
import { cargarDiccionario } from '../src/logica/diccionario';
import { LETRA_DE_EJEMPLO } from '../src/logica/letra-de-ejemplo';
import { limpiarPegado, textoDeHtml } from '../src/logica/pegado';
import { cargarDiccionarioIngles, leerBytes, versosDe } from './ayudas';

describe('ajustes de análisis', () => {
  it('parten de los valores por defecto del motor', () => {
    expect(opcionesDeAnalisis(AJUSTES_INICIALES)).toEqual({
      perfil: PERFILES.latino,
      tolerancia: 'estricta',
      alcanceVersos: 4,
    });
  });

  it('traducen el perfil, la tolerancia y el alcance', () => {
    const ajustes = { perfil: 'caribeno', tolerancia: 'flexible', alcance: 'todo' } as const;
    expect(opcionesDeAnalisis(ajustes)).toEqual({
      perfil: PERFILES.caribeno,
      tolerancia: 'flexible',
      alcanceVersos: 'todo',
    });
    expect(opcionesDeAnalisis({ ...ajustes, alcance: '16' }).alcanceVersos).toBe(16);
  });
});

describe('pegado', () => {
  it('quita los caracteres invisibles y unifica espacios y saltos', () => {
    expect(limpiarPegado('la\u00a0luna\u200b\ufeff ba\u00adja\u2028hoy\r\nsí')).toBe(
      'la luna baja\nhoy\nsí',
    );
  });

  it('no toca tildes, emojis compuestos ni líneas vacías', () => {
    const texto = 'canción ñ 👩‍🎤\n\n  «fin»';
    expect(limpiarPegado(texto)).toBe(texto);
  });
});

describe('pegado sin versión de texto plano', () => {
  // En el navegador lo hace DOMParser.
  const quitarEtiquetas = (html: string) => html.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&');

  it('convierte el HTML en una línea por bloque o salto', () => {
    const html = `<h1 style="color:red">Verso <b>uno</b></h1>
      <p>Verso
        dos<br>y tres</p><div>Rock &amp; rap</div>`;
    expect(textoDeHtml(html, quitarEtiquetas)).toBe('Verso uno\nVerso dos\ny tres\nRock & rap');
  });

  it('sin contenido no deja nada que pegar', () => {
    expect(textoDeHtml('', quitarEtiquetas)).toBe('');
    expect(textoDeHtml('<p> </p>\n<img src="foto.png">', quitarEtiquetas)).toBe('');
  });
});

describe('carga del diccionario', () => {
  const RUTAS = { texto: '/ingles.txt', indice: '/ingles.idx' };
  const desdeDisco = (ruta: string) => Promise.resolve(new Response(leerBytes(ruta.slice(1))));

  it('da el mismo diccionario que lee el motor en sus tests', async () => {
    const { diccionario } = await cargarDiccionario(RUTAS, desdeDisco, () => 0);
    const esperado = cargarDiccionarioIngles();
    for (const palabra of ['flow', 'freestyle', 'come', 'zyuganov', 'a']) {
      expect(diccionario.buscar(palabra)).toEqual(esperado.buscar(palabra));
    }
    expect(diccionario.buscar('freestyle')).toBeDefined();
    expect(diccionario.buscar('noexiste')).toBeUndefined();
  });

  it('mide solo el trabajo posterior a la descarga', async () => {
    const instantes = [100, 107.5];
    const { milisegundos } = await cargarDiccionario(
      RUTAS,
      desdeDisco,
      () => instantes.shift() ?? 0,
    );
    expect(milisegundos).toBe(7.5);
  });

  it('falla si un archivo no está', async () => {
    const pedir = () => Promise.resolve(new Response('', { status: 404 }));
    await expect(cargarDiccionario(RUTAS, pedir, () => 0)).rejects.toThrow('404');
  });

  it('falla si el servidor responde una página en lugar del archivo', async () => {
    const pedir = () =>
      Promise.resolve(new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }));
    await expect(cargarDiccionario(RUTAS, pedir, () => 0)).rejects.toThrow('/ingles.txt');
  });
});

describe('letra de ejemplo', () => {
  const versos = versosDe(LETRA_DE_EJEMPLO, { diccionarioIngles: cargarDiccionarioIngles() });
  const barras = versos.filter(({ silabas }) => silabas.length > 0);

  it('tiene 32 barras', () => {
    expect(barras).toHaveLength(32);
  });

  it('mezcla español e inglés, también dentro de un verso', () => {
    const mezcladas = barras.filter(({ silabas }) => {
      const lecturas = new Set(silabas.map(({ lectura }) => lectura));
      return lecturas.has('ingles') && lecturas.has('espanol');
    });
    expect(mezcladas.length).toBeGreaterThanOrEqual(6);
  });

  it('tiene rimas en casi todas sus barras', () => {
    expect(barras.filter(({ tramos }) => tramos.length > 0).length).toBeGreaterThanOrEqual(28);
  });
});
