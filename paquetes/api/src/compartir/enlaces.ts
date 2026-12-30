import {
  CUOTAS,
  type EnlaceCompartido,
  type RespuestaDeEnlaceNuevo,
} from '@rhymelab/contratos';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, or } from 'drizzle-orm';
import type { AccesoDeUsuario, Fila } from '../bd/acceso-de-usuario';
import { enlaceCompartido } from '../bd/esquema';
import { exigirLetraVigente } from '../bd/letra-vigente';
import { ErrorDeApi } from '../http/errores';
import { crearToken, resumirToken } from './token';

/** Ni revocado ni vencido. */
export function estaActivo(ahora: Date) {
  const { revocadoEn, venceEn } = enlaceCompartido;
  return and(isNull(revocadoEn), or(isNull(venceEn), gt(venceEn, ahora)));
}

function estaInactivo(ahora: Date) {
  const { revocadoEn, venceEn } = enlaceCompartido;
  return or(isNotNull(revocadoEn), lte(venceEn, ahora));
}

function presentar({
  id,
  creadoEn,
  venceEn,
  revocadoEn,
}: Omit<Fila<typeof enlaceCompartido>, 'usuarioId'>): EnlaceCompartido {
  return {
    id,
    creadoEn: creadoEn.toISOString(),
    venceEn: venceEn?.toISOString() ?? null,
    revocadoEn: revocadoEn?.toISOString() ?? null,
  };
}

async function descartarInactivos(acceso: AccesoDeUsuario, ahora: Date): Promise<void> {
  const inactivos = await acceso.buscar(enlaceCompartido, {
    donde: estaInactivo(ahora),
    orden: desc(enlaceCompartido.creadoEn),
  });
  const sobran = inactivos.slice(CUOTAS.enlacesInactivos).map(({ id }) => id);
  if (sobran.length > 0) await acceso.eliminar(enlaceCompartido, inArray(enlaceCompartido.id, sobran));
}

/** El token se devuelve solo aquí: después no hay forma de recuperarlo. */
export function crearEnlace(
  acceso: AccesoDeUsuario,
  letraId: string,
  venceEn: string | null,
  ahora: Date,
): Promise<RespuestaDeEnlaceNuevo> {
  const vencimiento = venceEn === null ? null : new Date(venceEn);
  if (vencimiento !== null && vencimiento <= ahora) {
    const mensaje = 'El vencimiento debe ser una fecha futura.';
    throw new ErrorDeApi('datos_invalidos', { detalles: [{ campo: 'venceEn', mensaje }] });
  }

  return acceso.transaccion(async (tx) => {
    // Sin esto, dos creaciones simultáneas pasarían juntas la cuota.
    await tx.bloquearEscrituras();
    await exigirLetraVigente(tx, letraId);
    if ((await tx.contar(enlaceCompartido, estaActivo(ahora))) >= CUOTAS.enlaces) {
      throw new ErrorDeApi('cuota_excedida');
    }
    await descartarInactivos(tx, ahora);

    const token = crearToken();
    const enlace = {
      id: crypto.randomUUID(),
      letraId,
      resumenToken: resumirToken(token),
      creadoEn: ahora,
      venceEn: vencimiento,
      revocadoEn: null,
    };
    await tx.insertar(enlaceCompartido, [enlace]);
    return { enlace: presentar(enlace), token };
  });
}

export async function listarEnlaces(
  acceso: AccesoDeUsuario,
  letraId: string,
): Promise<EnlaceCompartido[]> {
  await exigirLetraVigente(acceso, letraId);
  const enlaces = await acceso.buscar(enlaceCompartido, {
    donde: eq(enlaceCompartido.letraId, letraId),
    orden: desc(enlaceCompartido.creadoEn),
  });
  return enlaces.map(presentar);
}

/** Revocar un enlace ya revocado no cambia nada. */
export async function revocarEnlace(
  acceso: AccesoDeUsuario,
  id: string,
  ahora: Date,
): Promise<void> {
  const esEste = eq(enlaceCompartido.id, id);
  const [enlace] = await acceso.buscar(enlaceCompartido, { donde: esEste });
  if (enlace === undefined) throw new ErrorDeApi('no_encontrado');
  if (enlace.revocadoEn !== null) return;
  await acceso.actualizar(enlaceCompartido, { revocadoEn: ahora }, esEste);
}
