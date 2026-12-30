import type { ArchivoGuardado, MotivoDeEspera } from '../almacen/tipos';
import type { CausaDeParada, ColaDeArchivos } from './cola-de-archivos';
import { admitir, RECHAZOS_MAXIMOS } from './subida';
import type { EstadoDeRespaldo, EstadosDeRespaldo } from './texto-de-estado';

export type VistaDeCola = Pick<ColaDeArchivos<unknown>, 'enCurso' | 'parada' | 'descartados'>;

/** Cambia si cambia su archivo: un fallo con el anterior no dice nada del nuevo. */
export const claveDe = ({ recurso, id, archivoId }: ArchivoGuardado): string =>
  `${recurso} ${id} ${archivoId ?? ''}`;

const MOTIVOS_DE_PARADA: Readonly<Partial<Record<CausaDeParada, string>>> = {
  sinEspacio: 'No queda espacio en tu cuenta. Elimina pistas o tomas que no uses.',
};

const MOTIVOS_DE_REGISTRO: Readonly<Partial<Record<MotivoDeEspera, string>>> = {
  cuota_excedida: 'Tu cuenta llegó a su máximo de pistas o de tomas.',
  letra_inexistente: 'Falta sincronizar su letra.',
};
const RECHAZADO = 'El servidor no lo admitió.';

function estadoSinRespaldo(archivo: ArchivoGuardado, subidas: VistaDeCola): EstadoDeRespaldo {
  const admision = admitir(archivo);
  if (!admision.admitido) return { fase: 'soloAqui', motivo: admision.motivo };
  const clave = claveDe(archivo);
  if (subidas.enCurso === clave) return { fase: 'subiendo' };
  const descarte = subidas.descartados.get(clave);
  if (descarte !== undefined) return { fase: 'fallo', motivo: descarte };
  if (archivo.rechazos >= RECHAZOS_MAXIMOS) return { fase: 'fallo', motivo: RECHAZADO };
  const parada = subidas.parada && MOTIVOS_DE_PARADA[subidas.parada];
  return parada ? { fase: 'fallo', motivo: parada } : { fase: 'soloAqui' };
}

function estadoDe(
  archivo: ArchivoGuardado,
  subidas: VistaDeCola,
  bajadas: VistaDeCola,
): EstadoDeRespaldo {
  if (archivo.archivo === null) {
    const motivo = bajadas.descartados.get(claveDe(archivo));
    return motivo === undefined ? { fase: 'descargando' } : { fase: 'fallo', motivo };
  }
  if (archivo.archivoId === null) return estadoSinRespaldo(archivo, subidas);
  if (archivo.registrado) return { fase: 'respaldada' };
  // El archivo ya está, pero sin su registro ningún otro dispositivo lo ve.
  if (archivo.detenido === null) return { fase: 'subiendo' };
  return { fase: 'fallo', motivo: MOTIVOS_DE_REGISTRO[archivo.detenido] ?? RECHAZADO };
}

/** `null` si el servidor no tiene dónde guardar archivos: no hay nada que decir. */
export function estadosDe(
  archivos: readonly ArchivoGuardado[],
  subidas: VistaDeCola,
  bajadas: VistaDeCola,
): EstadosDeRespaldo | null {
  if (subidas.parada === 'sinServicio' || bajadas.parada === 'sinServicio') return null;
  return new Map(archivos.map((archivo) => [archivo.id, estadoDe(archivo, subidas, bajadas)]));
}
