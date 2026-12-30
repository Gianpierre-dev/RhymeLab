import { describe, expect, it } from 'vitest';
import { disposicionDeDescarga, sanearNombre } from '../src/biblioteca/nombre-de-archivo';

describe('nombre saneado', () => {
  it.each([
    ['un nombre normal queda igual', 'Mi beat ñandú (final).mp3', 'Mi beat ñandú (final).mp3'],
    ['sin carpetas de Unix', '../../etc/beat.mp3', 'beat.mp3'],
    ['sin carpetas de Windows', 'C:\\Users\\ana\\beat.MP3', 'beat.MP3'],
    ['sin caracteres de control', 'be\r\nSet-Cookie: a=1\0at.mp3', 'beSet-Cookie_ a=1at.mp3'],
    ['sin marcas que invierten el texto', 'beat\u202E3pm.mp3', 'beat3pm.mp3'],
    ['sin sustitutos sueltos', 'be\uD83Cat.mp3', 'beat.mp3'],
    ['sin puntos al inicio ni espacios sobrantes', '  ..beat.mp3 ', 'beat.mp3'],
    ['sin signos que Windows no admite', 'a<b>c:"d|e?f*.mp3', 'a_b_c__d_e_f_.mp3'],
    ['con un nombre si no queda nada', '///', 'audio.mp3'],
    ['con la extensión de su tipo', 'instalador.exe', 'instalador.exe.mp3'],
  ])('%s', (_caso, nombre, esperado) => {
    expect(sanearNombre(nombre, 'audio/mpeg')).toBe(esperado);
  });

  it('la extensión depende del tipo', () => {
    expect(sanearNombre('voz', 'audio/wav')).toBe('voz.wav');
    expect(sanearNombre('voz.wav', 'audio/ogg')).toBe('voz.wav.ogg');
  });

  it('acorta los nombres largos sin perder la extensión ni partir un emoji', () => {
    const corto = sanearNombre(`${'🎤'.repeat(127)}.mp3`, 'audio/mpeg');
    expect(corto).toMatch(/^(?:🎤)+\.mp3$/u);
    expect([...corto].length).toBeLessThanOrEqual(120);
  });
});

describe('disposición de la descarga', () => {
  it('siempre adjunta, con un nombre simple y el completo codificado', () => {
    expect(disposicionDeDescarga(`Ñandú's 100% (1).mp3`)).toBe(
      `attachment; filename="_and_'s 100_ (1).mp3"; filename*=UTF-8''%C3%91and%C3%BA%27s%20100%25%20%281%29.mp3`,
    );
  });

  it('un nombre no puede cerrar las comillas ni agregar otra cabecera', () => {
    const valor = disposicionDeDescarga('a"; filename="b.exe\r\nx: y');
    expect(valor).toMatch(/^attachment; filename="[^"\\\r\n]*"; filename\*=UTF-8''[\w%.~-]+$/);
  });
});
