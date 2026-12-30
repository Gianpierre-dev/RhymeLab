import { randomUUID } from 'node:crypto';
import { CUOTAS, type DatosDeLetra, type ResultadoDeCambio } from '@rhymelab/contratos';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { letra, letraVersion } from '../../src/bd/esquema';
import { crearEntorno, letraDePrueba, MINUTO, type Entorno, type UsuarioDePrueba } from '../ayudas';

const DIA = 24 * 60 * MINUTO;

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

function guardar(id: string, versionConocida: number, texto: string) {
  return ana.enviar('letras', { id, versionConocida, datos: letraDePrueba(libretaId, { texto }) });
}

function pedirRestauracion(id: string, version: number, versionConocida: number, idCambio: string = randomUUID()) {
  return ana.pedir(`/api/letras/${id}/versiones/${version}/restauracion`, {
    metodo: 'POST',
    cuerpo: { idCambio, versionConocida },
  });
}

async function restaurar(id: string, version: number, versionConocida: number, idCambio?: string) {
  const respuesta = await pedirRestauracion(id, version, versionConocida, idCambio);
  expect(respuesta.status).toBe(200);
  return (await respuesta.json()) as ResultadoDeCambio<DatosDeLetra>;
}

/** Todo texto que el usuario todavía puede recuperar: el de sus letras y el del historial. */
async function textosRecuperables(): Promise<string[]> {
  const actuales = await entorno.bd.select().from(letra).where(eq(letra.usuarioId, ana.id));
  const versiones = await entorno.bd
    .select()
    .from(letraVersion)
    .where(eq(letraVersion.usuarioId, ana.id));
  return [...actuales, ...versiones].map(({ texto }) => texto);
}

describe('restaurar no debe perder el texto que reemplaza', () => {
  it.each([
    ['enseguida', 0],
    ['cuatro minutos después', 4 * MINUTO],
    ['una hora después', 60 * MINUTO],
    ['una semana después', 7 * DIA],
  ])('guardado a un minuto de la última versión y restaurado %s', async (_caso, espera) => {
    const id = randomUUID();
    await guardar(id, 0, 'borrador');
    entorno.reloj.avanzar(MINUTO);
    await guardar(id, 1, 'verso definitivo');
    entorno.reloj.avanzar(espera);

    expect(await restaurar(id, 1, 2)).toMatchObject({ estado: 'aplicado' });
    expect(await textosRecuperables()).toContain('verso definitivo');
  });

  it('control: guardado cinco minutos después de la última versión sí queda', async () => {
    const id = randomUUID();
    await guardar(id, 0, 'borrador');
    entorno.reloj.avanzar(5 * MINUTO);
    await guardar(id, 1, 'verso definitivo');
    await restaurar(id, 1, 2);
    expect(await textosRecuperables()).toContain('verso definitivo');
  });

  it('control: con una versión conocida vieja nada se pierde', async () => {
    const id = randomUUID();
    await guardar(id, 0, 'borrador');
    entorno.reloj.avanzar(MINUTO);
    await guardar(id, 1, 'verso definitivo');
    expect(await restaurar(id, 1, 1)).toMatchObject({ estado: 'copia_en_conflicto' });
    expect(await textosRecuperables()).toContain('verso definitivo');
  });
});

describe('reenvío, cuotas y poda', () => {
  /** Deja la letra con el historial lleno: versiones 1 a `CUOTAS.versionesPorLetra`. */
  async function llenarHistorial(id: string): Promise<number> {
    await guardar(id, 0, 'la primera');
    const total = CUOTAS.versionesPorLetra;
    await entorno.bd.execute(sql`
      insert into letra_version (usuario_id, letra_id, version, titulo, texto, creado_en)
      select ${ana.id}, ${id}, n, '', 'texto ' || n, now() from generate_series(2, ${total}::int) n`);
    await entorno.bd.update(letra).set({ version: total }).where(eq(letra.id, id));
    entorno.reloj.avanzar(DIA);
    return total;
  }

  it('la poda sigue en su tope tras restaurar la más antigua', async () => {
    const id = randomUUID();
    const total = await llenarHistorial(id);
    expect(await restaurar(id, 1, total)).toMatchObject({ estado: 'aplicado', version: total + 1 });
    expect(await textosRecuperables()).toContain('la primera');
    expect(await entorno.bd.$count(letraVersion, eq(letraVersion.letraId, id))).toBe(total);
  });

  it('reenviar una restauración ya aplicada responde lo mismo aunque la poda se llevara esa versión', async () => {
    const id = randomUUID();
    const total = await llenarHistorial(id);
    const idCambio = randomUUID();
    const primera = await restaurar(id, 1, total, idCambio);
    const reenvio = await pedirRestauracion(id, 1, total, idCambio);
    expect(reenvio.status).toBe(200);
    expect(await reenvio.json()).toEqual(primera);
  });

  it('un idCambio usado en otro recurso se rechaza y no cambia la letra', async () => {
    const id = randomUUID();
    await guardar(id, 0, 'uno');
    entorno.reloj.avanzar(10 * MINUTO);
    await guardar(id, 1, 'dos');
    const idCambio = randomUUID();
    const datos = { modo: 'palabras', texto: 'a' } as const;
    await ana.enviar('estimulos', { idCambio, id: randomUUID(), versionConocida: 0, datos });
    expect(await restaurar(id, 1, 2, idCambio)).toMatchObject({
      estado: 'rechazado',
      motivo: 'cambio_reutilizado',
    });
    const fila = await entorno.bd.select().from(letra).where(eq(letra.id, id));
    expect(fila).toMatchObject([{ texto: 'dos', version: 2 }]);
  });

  it('en conflicto respeta la cuota de letras; sin conflicto no la necesita', async () => {
    const id = randomUUID();
    await guardar(id, 0, 'uno');
    entorno.reloj.avanzar(10 * MINUTO);
    await guardar(id, 1, 'dos');
    await entorno.bd.execute(sql`
      insert into letra (usuario_id, id, libreta_id, titulo, texto, version, cambio, creado_en, actualizado_en)
      select ${ana.id}, gen_random_uuid(), ${libretaId}, '', '', 1, -n, now(), now()
      from generate_series(1, ${CUOTAS.letras - 1}::int) n`);
    expect(await restaurar(id, 1, 1)).toMatchObject({ estado: 'rechazado', motivo: 'cuota_excedida' });
    expect(await restaurar(id, 1, 2)).toMatchObject({ estado: 'aplicado' });
  });

  it('una versión conocida futura no pisa la letra', async () => {
    const id = randomUUID();
    await guardar(id, 0, 'uno');
    entorno.reloj.avanzar(10 * MINUTO);
    await guardar(id, 1, 'dos');
    expect(await restaurar(id, 1, 99)).toMatchObject({ estado: 'copia_en_conflicto' });
    expect(await textosRecuperables()).toContain('dos');
  });
});
