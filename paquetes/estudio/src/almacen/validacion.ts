import {
  esquemaDatosDeAjuste,
  esquemaDatosDeLetra,
  esquemaDatosDeLibreta,
} from '@rhymelab/contratos';
import { crearLoop, crearRejilla, crearReproduccion } from '@rhymelab/ritmo';
import { rejillaDe, type AjustesDeRitmo } from '../logica/transporte';
import {
  MODOS_DE_ENTRENAMIENTO,
  UNIDADES_DE_CAMBIO,
  type BeatDeToma,
  type DatosDePista,
  type DatosDeSesion,
  type DatosDeToma,
  type DatosPorRecurso,
  type RecursoLocal,
} from './tipos';

export type Validacion<T> =
  | { readonly valido: true; readonly datos: T }
  | { readonly valido: false; readonly motivo: string };

type Validador<T> = (valor: unknown) => Validacion<T>;

/** La parte del estándar Standard Schema que implementan los esquemas de `contratos`. */
interface EsquemaDeContrato<T> {
  readonly '~standard': {
    readonly validate: (valor: unknown) => ResultadoDeEsquema<T> | Promise<ResultadoDeEsquema<T>>;
  };
}
type ResultadoDeEsquema<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly { readonly message: string }[] };

/** Valida con un esquema de `contratos`, sin depender de su librería. */
export function validarCon<T>(esquema: EsquemaDeContrato<T>): Validador<T> {
  return (valor) => {
    const resultado = esquema['~standard'].validate(valor);
    if (resultado instanceof Promise) throw new TypeError('El esquema debe ser síncrono.');
    if (resultado.issues === undefined) return { valido: true, datos: resultado.value };
    return { valido: false, motivo: resultado.issues[0]?.message ?? 'Los datos no son válidos.' };
  };
}

function conComprobacion<T>(esValido: (valor: unknown) => valor is T, motivo: string): Validador<T> {
  return (valor) => (esValido(valor) ? { valido: true, datos: valor } : { valido: false, motivo });
}

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null;
const esFecha = (valor: unknown) => typeof valor === 'string' && !Number.isNaN(Date.parse(valor));
const esUnoDe = (opciones: readonly string[], valor: unknown) =>
  typeof valor === 'string' && opciones.includes(valor);

function esPista(valor: unknown): valor is DatosDePista {
  if (!esObjeto(valor) || !(valor.archivo instanceof Blob)) return false;
  if (typeof valor.nombre !== 'string' || !esObjeto(valor.compas)) return false;
  try {
    // `ritmo` decide qué rejilla es válida.
    const { bpm, compas, primerTiempo } = valor as unknown as DatosDePista;
    crearRejilla({ bpm, compas, primerTiempo });
    return true;
  } catch {
    return false;
  }
}

function esSesion(valor: unknown): valor is DatosDeSesion {
  if (!esObjeto(valor) || !esObjeto(valor.intervalo)) return false;
  const { modo, intervalo, iniciadaEn, finalizadaEn, duracionSegundos, estimulos } = valor;
  return (
    esUnoDe(MODOS_DE_ENTRENAMIENTO, modo) &&
    esUnoDe(UNIDADES_DE_CAMBIO, intervalo.unidad) &&
    Number.isInteger(intervalo.cada) &&
    Number(intervalo.cada) > 0 &&
    esFecha(iniciadaEn) &&
    esFecha(finalizadaEn) &&
    Number.isInteger(duracionSegundos) &&
    Number(duracionSegundos) >= 0 &&
    Array.isArray(estimulos) &&
    estimulos.every((estimulo) => typeof estimulo === 'string')
  );
}

function esBeatDeToma(valor: unknown): valor is BeatDeToma {
  if (!esObjeto(valor) || !esObjeto(valor.ajustes) || !esObjeto(valor.ajustes.compas)) return false;
  const { pista } = valor;
  const pistaValida =
    pista === null ||
    (esObjeto(pista) && typeof pista.nombre === 'string' && Number.isFinite(pista.duracion));
  if (!pistaValida || !Number.isFinite(valor.ajustes.tono)) return false;
  try {
    // Lo mismo que hará el reproductor al volver a ponerlo.
    const ajustes = valor.ajustes as unknown as AjustesDeRitmo;
    crearReproduccion({
      rejilla: rejillaDe(ajustes, true),
      origen: { reproduccion: 0, pista: 0 },
      velocidad: ajustes.velocidad,
      loop: crearLoop(ajustes.loop),
    });
    return typeof ajustes.loopActivo === 'boolean';
  } catch {
    return false;
  }
}

function esToma(valor: unknown): valor is DatosDeToma {
  if (!esObjeto(valor) || !(valor.audio instanceof Blob)) return false;
  const { letraId, duracionSegundos, inicioDePista, latencia, desfase, beat, grabadaEn } = valor;
  return (
    typeof letraId === 'string' &&
    Number.isFinite(duracionSegundos) &&
    Number(duracionSegundos) > 0 &&
    Number.isFinite(inicioDePista) &&
    Number.isFinite(latencia) &&
    Number.isInteger(desfase) &&
    esBeatDeToma(beat) &&
    esFecha(grabadaEn)
  );
}

export const VALIDADORES: { readonly [R in RecursoLocal]: Validador<DatosPorRecurso[R]> } = {
  libretas: validarCon(esquemaDatosDeLibreta),
  letras: validarCon(esquemaDatosDeLetra),
  ajustes: validarCon(esquemaDatosDeAjuste),
  pistas: conComprobacion(esPista, 'La pista guardada no es válida.'),
  sesiones: conComprobacion(esSesion, 'La sesión guardada no es válida.'),
  tomas: conComprobacion(esToma, 'La toma guardada no es válida.'),
};
