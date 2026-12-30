import type {
  Cambio,
  MotivoDeRechazo,
  Recurso,
  RegistroInformado,
  RegistroSincronizado,
  RespuestaDeTraida,
  ResultadoDeCambio,
} from '@rhymelab/contratos';
import { asc, eq, gt, isNull, lt } from 'drizzle-orm';
import type { AccesoDeUsuario, Fila } from '../bd/acceso-de-usuario';
import { cambioAplicado } from '../bd/esquema';
import type { Almacen, MarcasDeGuardado, TablaSincronizada } from './almacen';
import { huellaDe } from './huella';
import { Presupuesto } from './presupuesto';

/** Pasado este plazo, un cambio reenviado se trata como uno nuevo. */
const MEMORIA_DE_CAMBIOS = 90 * 24 * 60 * 60_000;

/** Registros que se leen por vez: acota lo que se carga de más al recortar una página. */
const REGISTROS_POR_TANDA = 10;

type Decision = 'guardar' | 'inexistente' | 'ya_eliminado' | 'conflicto';

/** Un cambio con el resumen que permite reconocerlo si se reenvía. */
type CambioConHuella<TDatos> = Cambio<TDatos> & { readonly huella: string };

interface MarcasDeRegistro {
  readonly id: string;
  readonly version: number;
  readonly actualizadoEn: Date;
}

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

function presentarMarcas({ id, version, actualizadoEn }: MarcasDeRegistro) {
  return { id, version, actualizadoEn: actualizadoEn.toISOString() };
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
    const presupuesto = new Presupuesto();
    const resultados: ResultadoDeCambio<TDatos>[] = [];
    for (const cambio of cambios) {
      resultados.push(await this.enviarUno(acceso, cambio, huellaDe(cambio), presupuesto));
    }
    return resultados;
  }

  /** `huella` identifica lo que pidió el cliente, aunque los datos los haya armado el servidor. */
  enviarUno(
    acceso: AccesoDeUsuario,
    cambio: Cambio<TDatos>,
    huella: string,
    presupuesto = new Presupuesto(),
  ): Promise<ResultadoDeCambio<TDatos>> {
    return acceso.transaccion((tx) => this.aplicar(tx, { ...cambio, huella }, presupuesto));
  }

  /** La página se corta por cantidad o por peso, pero siempre avanza al menos un registro. */
  traer(acceso: AccesoDeUsuario, desde: number, limite: number): Promise<RespuestaDeTraida<TDatos>> {
    const { tabla } = this.almacen;
    return acceso.lecturaCoherente(async (lectura) => {
      const presupuesto = new Presupuesto();
      const registros: RegistroSincronizado<TDatos>[] = [];
      let cursor = desde;

      while (registros.length < limite) {
        const pedidos = Math.min(REGISTROS_POR_TANDA, limite - registros.length);
        const filas = await lectura.buscar(tabla, {
          donde: gt(tabla.cambio, cursor),
          orden: asc(tabla.cambio),
          limite: pedidos + 1,
        });
        const tanda = filas.slice(0, pedidos);
        const presentados = await this.presentar(lectura, tanda);
        for (const [i, registro] of presentados.entries()) {
          const cabe = presupuesto.gastar(registro);
          if (!cabe && registros.length > 0) return { registros, cursor, hayMas: true };
          registros.push(registro);
          cursor = tanda[i]?.cambio ?? cursor;
        }
        if (filas.length <= pedidos) return { registros, cursor, hayMas: false };
      }
      return { registros, cursor, hayMas: true };
    });
  }

  leer(acceso: AccesoDeUsuario, id: string): Promise<RegistroSincronizado<TDatos> | undefined> {
    return acceso.lecturaCoherente(async (lectura) => {
      const fila = await this.buscarFila(lectura, id);
      return fila === undefined ? undefined : this.presentarUno(lectura, fila);
    });
  }

  private async aplicar(
    tx: AccesoDeUsuario,
    cambio: CambioConHuella<TDatos>,
    presupuesto: Presupuesto,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const { idCambio, id } = cambio;
    // Va primero: desde aquí ninguna otra escritura del usuario se intercala.
    const numero = await tx.reservarCambio();
    const repetido = await this.repetir(tx, cambio, presupuesto);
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
        return this.resolverConflicto(tx, cambio, numero, presupuesto);
    }
  }

  /** Respuesta de un cambio que ya se había guardado, si lo hay. */
  private async repetir(
    tx: AccesoDeUsuario,
    cambio: CambioConHuella<TDatos>,
    presupuesto: Presupuesto,
  ): Promise<ResultadoDeCambio<TDatos> | undefined> {
    const { idCambio, id } = cambio;
    const [aplicado] = await tx.buscar(cambioAplicado, { donde: eq(cambioAplicado.id, idCambio) });
    if (aplicado === undefined) return undefined;

    const esElMismo =
      aplicado.recurso === this.recurso &&
      aplicado.registroId === id &&
      (aplicado.huella === null || aplicado.huella === cambio.huella);
    if (!esElMismo) return { idCambio, id, estado: 'rechazado', motivo: 'cambio_reutilizado' };
    if (aplicado.copiaId !== null) {
      return this.informarCopia(tx, cambio, aplicado.copiaId, presupuesto);
    }
    return { idCambio, id, estado: 'aplicado', version: aplicado.version };
  }

  private async guardar(
    tx: AccesoDeUsuario,
    cambio: CambioConHuella<TDatos>,
    numero: number,
    previa: Fila<T> | undefined,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const { idCambio, id } = cambio;
    const marcas = { version: (previa?.version ?? 0) + 1, cambio: numero, ahora: this.reloj() };

    if (cambio.eliminado) {
      await this.eliminar(tx, id, marcas);
    } else {
      const motivo = await this.motivoDeRechazo(tx, cambio.datos, previa);
      if (motivo !== null) return { idCambio, id, estado: 'rechazado', motivo };
      await this.almacen.guardar(tx, id, cambio.datos, marcas, previa);
    }
    await this.recordar(tx, cambio, marcas, null);
    return { idCambio, id, estado: 'aplicado', version: marcas.version };
  }

  private async resolverConflicto(
    tx: AccesoDeUsuario,
    cambio: CambioConHuella<TDatos>,
    numero: number,
    presupuesto: Presupuesto,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const { idCambio, id } = cambio;
    if (cambio.eliminado || !this.almacen.copiaLosConflictos) {
      const actual = await this.informar(tx, id, presupuesto);
      return { idCambio, id, estado: 'conflicto', actual };
    }

    const motivo = await this.motivoDeRechazo(tx, cambio.datos, undefined);
    if (motivo !== null) return { idCambio, id, estado: 'rechazado', motivo };

    const copiaId = crypto.randomUUID();
    const marcas = { version: 1, cambio: numero, ahora: this.reloj(), copiaDe: id };
    await this.almacen.guardar(tx, copiaId, cambio.datos, marcas, undefined);
    await this.recordar(tx, cambio, marcas, copiaId);
    return this.informarCopia(tx, cambio, copiaId, presupuesto);
  }

  /** `previa` es la fila que se va a reemplazar; sin ella, el registro es nuevo. */
  private async motivoDeRechazo(
    tx: AccesoDeUsuario,
    datos: TDatos,
    previa: Fila<T> | undefined,
  ): Promise<MotivoDeRechazo | null> {
    const motivo = (await this.almacen.revisar?.(tx, datos)) ?? null;
    if (motivo !== null) return motivo;

    const { cuota, tabla } = this.almacen;
    const yaCuenta = previa !== undefined && previa.eliminadoEn === null;
    if (cuota === undefined || yaCuenta) return null;
    const vigentes = await tx.contar(tabla, isNull(tabla.eliminadoEn));
    if (vigentes >= cuota.vigentes) return 'cuota_excedida';
    if (previa !== undefined) return null;
    return (await tx.contar(tabla)) >= cuota.conEliminados ? 'cuota_excedida' : null;
  }

  private async eliminar(tx: AccesoDeUsuario, id: string, marcas: MarcasDeGuardado): Promise<void> {
    const { version, cambio, ahora } = marcas;
    const tabla: TablaSincronizada = this.almacen.tabla;
    await tx.actualizar(
      tabla,
      { version, cambio, actualizadoEn: ahora, eliminadoEn: ahora },
      eq(tabla.id, id),
    );
    await this.almacen.alEliminar?.(tx, id, ahora);
  }

  private async recordar(
    tx: AccesoDeUsuario,
    cambio: CambioConHuella<TDatos>,
    { version, ahora }: MarcasDeGuardado,
    copiaId: string | null,
  ): Promise<void> {
    const limite = new Date(ahora.getTime() - MEMORIA_DE_CAMBIOS);
    await tx.eliminar(cambioAplicado, lt(cambioAplicado.creadoEn, limite));
    await tx.insertar(cambioAplicado, [
      {
        id: cambio.idCambio,
        recurso: this.recurso,
        registroId: cambio.id,
        version,
        copiaId,
        huella: cambio.huella,
        creadoEn: ahora,
      },
    ]);
  }

  private async informarCopia(
    tx: AccesoDeUsuario,
    { idCambio, id }: Cambio<TDatos>,
    copiaId: string,
    presupuesto: Presupuesto,
  ): Promise<ResultadoDeCambio<TDatos>> {
    const copia = await this.informar(tx, copiaId, presupuesto);
    const actual = await this.informar(tx, id, presupuesto);
    return { idCambio, id, estado: 'copia_en_conflicto', copia, actual };
  }

  /** El registro completo, o solo su versión si la respuesta ya pesa demasiado. */
  private async informar(
    acceso: AccesoDeUsuario,
    id: string,
    presupuesto: Presupuesto,
  ): Promise<RegistroInformado<TDatos>> {
    const fila = await this.buscarFila(acceso, id);
    if (fila === undefined) throw new Error(`Falta un registro de ${this.recurso}`);
    if (presupuesto.agotado && fila.eliminadoEn === null) {
      return { ...presentarMarcas(fila), eliminado: false, datosOmitidos: true };
    }
    const registro = await this.presentarUno(acceso, fila);
    presupuesto.gastar(registro);
    return registro;
  }

  private async buscarFila(acceso: AccesoDeUsuario, id: string): Promise<Fila<T> | undefined> {
    const { tabla } = this.almacen;
    const [fila] = await acceso.buscar(tabla, { donde: eq(tabla.id, id) });
    return fila;
  }

  private async presentarUno(
    acceso: AccesoDeUsuario,
    fila: Fila<T>,
  ): Promise<RegistroSincronizado<TDatos>> {
    const [registro] = await this.presentar(acceso, [fila]);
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

    return filas.map((fila) => {
      const marcas = presentarMarcas(fila);
      const suyos = datosPorId.get(fila.id);
      return suyos === undefined
        ? { ...marcas, eliminado: true }
        : { ...marcas, eliminado: false, datos: suyos };
    });
  }
}
