import { describe, expect, it } from 'vitest';
import { analizarLetra, type OpcionesAnalisis, type TramoRima } from '../src/index';

interface TramoLeido {
  readonly texto: string;
  readonly idGrupo: number;
  readonly partes: readonly (readonly [string, number])[];
}

function tramosDe(texto: string, opciones: Partial<OpcionesAnalisis> = {}): TramoLeido[] {
  const { versos } = analizarLetra(texto, { tolerancia: 'estricta', ...opciones });
  return versos.flatMap(({ tramos }) =>
    tramos.map((tramo: TramoRima) => ({
      texto: texto.slice(tramo.inicio, tramo.fin),
      idGrupo: tramo.idGrupo,
      partes: tramo.partes.map((parte) => [texto.slice(parte.inicio, parte.fin), parte.idRama]),
    })),
  );
}

function tramoCon(tramos: readonly TramoLeido[], texto: string): TramoLeido {
  const tramo = tramos.find((candidato) => candidato.texto === texto);
  if (tramo === undefined) throw new Error(`No hay un tramo «${texto}»`);
  return tramo;
}

describe('ramas de un grupo de rima', () => {
  it('deja en una sola rama a los tramos que coinciden en todo lo que comparten', () => {
    const tramos = tramosDe('aunque ya ni nos miremos\nya nos veremos por el centro');

    expect(tramos.map(({ texto }) => texto)).toEqual(['remos', 'nos veremos', 'por el centro']);
    for (const { texto, idGrupo, partes } of tramos) {
      expect(partes).toEqual([[texto, idGrupo]]);
    }
  });

  it('separa en otra rama lo que un tramo solo comparte con parte del grupo', () => {
    const tramos = tramosDe(
      'dame la mano\nespera tras tanto\nfigura de barro\neso que guardo',
    );
    const mano = tramoCon(tramos, 'la mano');
    const barro = tramoCon(tramos, 'de barro');
    const guardo = tramoCon(tramos, 'que guardo');

    expect(new Set(tramos.map(({ idGrupo }) => idGrupo)).size).toBe(1);
    // A igual cantidad de tramos, la rama que aparece primero conserva la del grupo.
    expect(mano.partes).toEqual([['la mano', mano.idGrupo]]);
    expect(tramoCon(tramos, 'tras tanto').partes).toEqual([['tras tanto', mano.idGrupo]]);

    const [[, ramaNueva] = ['', 0]] = barro.partes;
    expect(barro.partes).toEqual([
      ['de ', ramaNueva],
      ['barro', barro.idGrupo],
    ]);
    expect(guardo.partes).toEqual([
      ['que ', ramaNueva],
      ['guardo', guardo.idGrupo],
    ]);
    expect(ramaNueva).toBeGreaterThan(barro.idGrupo);
  });

  it('conserva la rama del grupo en la variante que reúne más tramos', () => {
    const tramos = tramosDe(
      'dame la mano\nespera tras tanto\nfigura de barro\neso que guardo\nmira ese mármol',
    );
    const mano = tramoCon(tramos, 'la mano');
    const [[, ramaNueva] = ['', 0]] = mano.partes;

    expect(mano.partes).toEqual([
      ['la ', ramaNueva],
      ['mano', mano.idGrupo],
    ]);
    expect(ramaNueva).not.toBe(mano.idGrupo);
    expect(tramoCon(tramos, 'tras tanto').partes).toEqual([
      ['tras ', ramaNueva],
      ['tanto', mano.idGrupo],
    ]);
    expect(tramoCon(tramos, 'de barro').partes).toEqual([['de barro', mano.idGrupo]]);
    expect(tramoCon(tramos, 'que guardo').partes).toEqual([['que guardo', mano.idGrupo]]);
    expect(tramoCon(tramos, 'se mármol').partes).toEqual([['se mármol', mano.idGrupo]]);
  });

  it('cubre cada tramo con sus partes, seguidas y sin huecos', () => {
    const texto =
      'dame la mano\nespera tras tanto\nfigura de barro\neso que guardo\ntengo algo\nlo he dado';
    const { versos } = analizarLetra(texto, { tolerancia: 'flexible' });
    const tramos = versos.flatMap((verso) => verso.tramos);

    expect(tramos.length).toBeGreaterThan(4);
    for (const { inicio, fin, partes } of tramos) {
      expect(partes[0]?.inicio).toBe(inicio);
      expect(partes.at(-1)?.fin).toBe(fin);
      partes.forEach((parte, indice) => {
        expect(parte.fin).toBeGreaterThan(parte.inicio);
        if (indice > 0) expect(parte.inicio).toBe(partes[indice - 1]?.fin);
      });
    }
  });

  it('no reparte en ramas una rima marcada a mano', () => {
    const texto = 'una casa\nun perro';
    const tramos = tramosDe(texto, {
      rimasManuales: [
        [
          { inicio: 4, fin: 8 },
          { inicio: 12, fin: 17 },
        ],
      ],
    });

    expect(tramos).toEqual([
      { texto: 'casa', idGrupo: 1, partes: [['casa', 1]] },
      { texto: 'perro', idGrupo: 1, partes: [['perro', 1]] },
    ]);
  });
});
