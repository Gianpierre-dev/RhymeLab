import type { DatosDeAjuste, DatosDeEstimulo, DatosDeLibreta } from '@rhymelab/contratos';
import type { DatosDeSesion } from './tipos';

export interface TresVersiones<T> {
  /** Lo último en que los dos lados coincidían, si se sabe. */
  readonly base: T | undefined;
  readonly local: T;
  readonly remoto: T;
}

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null;

/** Compara datos que se pueden escribir como JSON. */
export function sonIguales(uno: unknown, otro: unknown): boolean {
  if (Object.is(uno, otro)) return true;
  if (!esObjeto(uno) || !esObjeto(otro) || Array.isArray(uno) !== Array.isArray(otro)) return false;
  const claves = Object.keys(uno);
  if (claves.length !== Object.keys(otro).length) return false;
  return claves.every((clave) => clave in otro && sonIguales(uno[clave], otro[clave]));
}

/** Lo que cambió un solo lado, se toma de ese lado; si cambiaron los dos, vale lo de aquí. */
function elegir<T>(base: T | undefined, local: T, remoto: T): T {
  return sonIguales(local, base) ? remoto : local;
}

type Pronunciaciones = DatosDeLibreta['pronunciaciones'];

function fusionarPronunciaciones(
  base: Pronunciaciones,
  local: Pronunciaciones,
  remoto: Pronunciaciones,
): Pronunciaciones {
  const [deBase, deLocal, deRemoto] = [base, local, remoto].map(
    (entradas) => new Map(entradas.map((entrada) => [entrada.palabra, entrada])),
  );
  const palabras = new Set([...remoto, ...local].map(({ palabra }) => palabra));
  return [...palabras]
    .map((palabra) => elegir(deBase?.get(palabra), deLocal?.get(palabra), deRemoto?.get(palabra)))
    .filter((entrada) => entrada !== undefined);
}

/** Palabra por palabra. Sin base, se conservan las de los dos lados. */
export function fusionarLibretas({
  base,
  local,
  remoto,
}: TresVersiones<DatosDeLibreta>): DatosDeLibreta {
  return {
    nombre: elegir(base?.nombre, local.nombre, remoto.nombre),
    pronunciaciones: fusionarPronunciaciones(
      base?.pronunciaciones ?? [],
      local.pronunciaciones,
      remoto.pronunciaciones,
    ),
  };
}

export function fusionarEstimulos({
  base,
  local,
  remoto,
}: TresVersiones<DatosDeEstimulo>): DatosDeEstimulo {
  return {
    modo: elegir(base?.modo, local.modo, remoto.modo),
    texto: elegir(base?.texto, local.texto, remoto.texto),
  };
}

/** Una sesión solo crece mientras se entrena: vale la que duró más. */
export function fusionarSesiones({ local, remoto }: TresVersiones<DatosDeSesion>): DatosDeSesion {
  return remoto.duracionSegundos > local.duracionSegundos ? remoto : local;
}

/** Ajuste por ajuste. Sin base, valen los de la cuenta: los de aquí pueden ser los iniciales. */
export function fusionarAjustes({
  base,
  local,
  remoto,
}: TresVersiones<DatosDeAjuste>): DatosDeAjuste {
  if (base === undefined) return remoto;
  return {
    perfil: elegir(base.perfil, local.perfil, remoto.perfil),
    tolerancia: elegir(base.tolerancia, local.tolerancia, remoto.tolerancia),
    alcanceVersos: elegir(base.alcanceVersos, local.alcanceVersos, remoto.alcanceVersos),
  };
}
