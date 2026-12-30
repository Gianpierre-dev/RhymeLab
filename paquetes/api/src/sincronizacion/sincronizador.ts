import type {
  Cambio,
  Recurso,
  RegistroSincronizado,
  RespuestaDeTraida,
  ResultadoDeCambio,
} from '@rhymelab/contratos';
import { asc, eq, gt, lt } from 'drizzle-orm';
import type { AccesoDeUsuario, Fila } from '../bd/acceso-de-usuario';
import { cambioAplicado } from '../bd/esquema';
import type { Almacen, MarcasDeGuardado, TablaSincronizada } from './almacen';

/** Pasado este plazo, un cambio reenviado se trata como uno nuevo. */
const MEMORIA_DE_CAMBIOS = 90 * 24 * 60 * 60_000;

type Decision = 'guardar' | 'inexistente' | 'ya_eliminado' | 'conflicto';

/** Compara lo que el cliente conocía con lo que hay en el servidor. */
function decidir(
  previa: { version: number; eliminadoEn: Date | null } | undefined,
  { versionConocida, eliminado }: Cambio<unknown>,
): Decision {
  if (previa === undefined) {
    return versionConocida === 0 && !eliminado ? 'guardar' : 'inexistente';
  }
  if (eliminado && previa.eliminadoEn !== null) return 'ya_eliminado';
  return previa.version === versionConocida ? 'guardar' : 'conflicto';
}

/** Envío y traída de cambios de un recurso, igual para todos. */
export class Sincronizador<T extends TablaSincronizada, TDatos> {
  constructor(
    private readonly recurso: Recurso,
    private readonly almacen: Almacen<T, TDatos>,
    private readonly reloj: () => Date,
  ) {}

  /** Cada cambio va en su propia transacción: uno rechazado no arrastra a los demás. */
  async enviar(
    acceso: AccesoDeUsuario,
    cambios: readonly Cambio<TDatos>[],
  ): Promise<ResultadoDeCambio<TDatos>[]> {
    const resultados: ResultadoDeCambio<TDatos>[] = [];
    for (const cambio of cambios) {
      resultados.push(await acceso.transaccion((tx) => this.aplicar(tx, cambio)));
    }
    return resultados;
  }

  traer(acceso: AccesoDeUsuario, desde: number, limite: number): Promise<RespuestaDeTraida<TDatos>> {
    const { tabla } = this.almacen;
    return acceso.lecturaCoherente(async (lectura) => {
      const filas = await lectura.buscar(tabla, {
        donde: gt(tabla.cambio, desde),
        orden: asc(tabla.cambio),
        limite: limite + 1,
      });
      const pagina = filas.slice(0, limite);
      return {
        registros: await this.presentar(lectura, pagina),
        cursor: pagina.at(-1)?.cambio ?? desde,
        hayMas: filas.length > limite,
      };
    });
  }

  leer(acceso: AccesoDeUsuario, id: string): Promise<RegistroSincronizado<TDatos> | undefined> {
    return acceso.lecturaCoherente((lectura) => this.leerRegistro(lectura, id));
  }

  private async aplicar(
    tx: AccesoDeUsuario,
    cambio: Cambio<TDatos>,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const { idCambio, id } = cambio;
    // Va primero: desde aquí ninguna otra escritura del usuario se intercala.
    const numero = await tx.reservarCambio();
    const repetido = await this.repetir(tx, cambio);
    if (repetido !== undefined) return repetido;

    const previa = await this.buscarFila(tx, id);
    switch (decidir(previa, cambio)) {
      case 'inexistente':
        return { idCambio, id, estado: 'inexistente' };
      case 'ya_eliminado':
        return { idCambio, id, estado: 'aplicado', version: previa?.version ?? 0 };
      case 'guardar':
        return this.guardar(tx, cambio, numero, previa);
      case 'conflicto':
        return this.resolverConflicto(tx, cambio, numero);
    }
  }

  /** Respuesta de un cambio que ya se había guardado, si lo hay. */
  private async repetir(
    tx: AccesoDeUsuario,
    { idCambio, id }: Cambio<TDatos>,
  ): Promise<ResultadoDeCambio<TDatos> | undefined> {
    const [aplicado] = await tx.buscar(cambioAplicado, { donde: eq(cambioAplicado.id, idCambio) });
    if (aplicado === undefined) return undefined;
    if (aplicado.recurso !== this.recurso || aplicado.registroId !== id) {
      return { idCambio, id, estado: 'rechazado', motivo: 'cambio_reutilizado' };
    }
    if (aplicado.copiaId !== null) return this.informarCopia(tx, idCambio, id, aplicado.copiaId);
    return { idCambio, id, estado: 'aplicado', version: aplicado.version };
  }

  private async guardar(
    tx: AccesoDeUsuario,
    cambio: Cambio<TDatos>,
    numero: number,
    previa: Fila<T> | undefined,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const { idCambio, id } = cambio;
    const marcas = { version: (previa?.version ?? 0) + 1, cambio: numero, ahora: this.reloj() };

    if (cambio.eliminado) {
      await this.eliminar(tx, id, marcas);
    } else {
      const motivo = await this.almacen.revisar?.(tx, cambio.datos);
      if (motivo) return { idCambio, id, estado: 'rechazado', motivo };
      await this.almacen.guardar(tx, id, cambio.datos, marcas, previa);
    }
    await this.recordar(tx, cambio, marcas, null);
    return { idCambio, id, estado: 'aplicado', version: marcas.version };
  }

  private async resolverConflicto(
    tx: AccesoDeUsuario,
    cambio: Cambio<TDatos>,
    numero: number,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const { idCambio, id } = cambio;
    if (cambio.eliminado || !this.almacen.copiaLosConflictos) {
      return { idCambio, id, estado: 'conflicto', actual: await this.exigirRegistro(tx, id) };
    }

    const motivo = await this.almacen.revisar?.(tx, cambio.datos);
    if (motivo) return { idCambio, id, estado: 'rechazado', motivo };

    const copiaId = crypto.randomUUID();
    const marcas = { version: 1, cambio: numero, ahora: this.reloj(), copiaDe: id };
    await this.almacen.guardar(tx, copiaId, cambio.datos, marcas, undefined);
    await this.recordar(tx, cambio, marcas, copiaId);
    return this.informarCopia(tx, idCambio, id, copiaId);
  }

  private async eliminar(tx: AccesoDeUsuario, id: string, marcas: MarcasDeGuardado): Promise<void> {
    const { version, cambio, ahora } = marcas;
    const tabla: TablaSincronizada = this.almacen.tabla;
    await tx.actualizar(
      tabla,
      { version, cambio, actualizadoEn: ahora, eliminadoEn: ahora },
      eq(tabla.id, id),
    );
  }

  private async recordar(
    tx: AccesoDeUsuario,
    { idCambio, id }: Cambio<TDatos>,
    { version, ahora }: MarcasDeGuardado,
    copiaId: string | null,
  ): Promise<void> {
    const limite = new Date(ahora.getTime() - MEMORIA_DE_CAMBIOS);
    await tx.eliminar(cambioAplicado, lt(cambioAplicado.creadoEn, limite));
    await tx.insertar(cambioAplicado, [
      { id: idCambio, recurso: this.recurso, registroId: id, version, copiaId, creadoEn: ahora },
    ]);
  }

  private async informarCopia(
    tx: AccesoDeUsuario,
    idCambio: string,
    id: string,
    copiaId: string,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const copia = await this.exigirRegistro(tx, copiaId);
    const actual = await this.exigirRegistro(tx, id);
    return { idCambio, id, estado: 'copia_en_conflicto', copia, actual };
  }

  private async buscarFila(acceso: AccesoDeUsuario, id: string): Promise<Fila<T> | undefined> {
    const { tabla } = this.almacen;
    const [fila] = await acceso.buscar(tabla, { donde: eq(tabla.id, id) });
    return fila;
  }

  private async leerRegistro(
    acceso: AccesoDeUsuario,
    id: string,
  ): Promise<RegistroSincronizado<TDatos> | undefined> {
    const fila = await this.buscarFila(acceso, id);
    if (fila === undefined) return undefined;
    const [registro] = await this.presentar(acceso, [fila]);
    return registro;
  }

  private async exigirRegistro(
    acceso: AccesoDeUsuario,
    id: string,
  ): Promise<RegistroSincronizado<TDatos>> {
    const registro = await this.leerRegistro(acceso, id);
    if (registro === undefined) throw new Error(`Falta un registro de ${this.recurso}`);
    return registro;
  }

  /** Un registro eliminado se informa sin su contenido. */
  private async presentar(
    acceso: AccesoDeUsuario,
    filas: readonly Fila<T>[],
  ): Promise<RegistroSincronizado<TDatos>[]> {
    const vigentes = filas.filter(({ eliminadoEn }) => eliminadoEn === null);
    const datos = vigentes.length === 0 ? [] : await this.almacen.leerDatos(acceso, vigentes);
    const datosPorId = new Map(vigentes.map(({ id }, i) => [id, datos[i]]));

    return filas.map(({ id, version, actualizadoEn }) => {
      const marcas = { id, version, actualizadoEn: actualizadoEn.toISOString() };
      const suyos = datosPorId.get(id);
      return suyos === undefined
        ? { ...marcas, eliminado: true }
        : { ...marcas, eliminado: false, datos: suyos };
    });
  }
}
