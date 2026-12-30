import {
  esquemaDatosDeAjuste,
  esquemaDatosDeEstimulo,
  esquemaDatosDeLetra,
  esquemaDatosDeLibreta,
  esquemaDatosDePista,
  esquemaDatosDeToma,
  MODOS_DE_ENTRENAMIENTO,
  UNIDADES_DE_CAMBIO,
} from '@rhymelab/contratos';
import { crearLoop, crearRejilla, crearReproduccion } from '@rhymelab/ritmo';
import { rejillaDe, type AjustesDeRitmo } from '../logica/transporte';
import { validarCon, type Validador } from '../logica/validar';
import { desdeLaNube } from './forma-en-la-nube';
import { sanearSesion } from './sesion-admisible';
import type {
  BeatDeToma,
  DatosDePista,
  DatosDeSesion,
  DatosDeToma,
  DatosEnLaNube,
  DatosPorRecurso,
  RecursoLocal,
} from './tipos';

export { validarCon, type Validacion } from '../logica/validar';

function conComprobacion<T>(esValido: (valor: unknown) => valor is T, motivo: string): Validador<T> {
  return (valor) => (esValido(valor) ? { valido: true, datos: valor } : { valido: false, motivo });
}

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null;
const esFecha = (valor: unknown) => typeof valor === 'string' && !Number.isNaN(Date.parse(valor));
const esUnoDe = (opciones: readonly string[], valor: unknown) =>
  typeof valor === 'string' && opciones.includes(valor);

/** El archivo está aquí o, si todavía no se descargó, en la nube. */
function esArchivo(archivo: unknown, archivoId: unknown): boolean {
  if (archivoId !== undefined && typeof archivoId !== 'string') return false;
  return archivo instanceof Blob || (archivo === null && archivoId !== undefined);
}

const esDuracion = (valor: unknown) => Number.isFinite(valor) && Number(valor) > 0;

function esPista(valor: unknown): valor is DatosDePista {
  if (!esObjeto(valor) || !esArchivo(valor.archivo, valor.archivoId)) return false;
  if (typeof valor.nombre !== 'string' || !esObjeto(valor.compas)) return false;
  if (valor.duracionSegundos !== undefined && !esDuracion(valor.duracionSegundos)) return false;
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

const comoSesion = conComprobacion(esSesion, 'La sesión guardada no es válida.');

/** También corrige las que se guardaron con tiempos que el servidor no admite. */
const validarSesion: Validador<DatosDeSesion> = (valor) => {
  const leida = comoSesion(valor);
  return leida.valido ? { valido: true, datos: sanearSesion(leida.datos) } : leida;
};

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
  if (!esObjeto(valor) || !esArchivo(valor.audio, valor.archivoId)) return false;
  const { letraId, duracionSegundos, inicioDePista, latencia, desfase, beat, grabadaEn } = valor;
  return (
    typeof letraId === 'string' &&
    esDuracion(duracionSegundos) &&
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
  sesiones: validarSesion,
  estimulos: validarCon(esquemaDatosDeEstimulo),
  tomas: conComprobacion(esToma, 'La toma guardada no es válida.'),
};

const comoPistaEnLaNube = validarCon(esquemaDatosDePista);
const comoTomaEnLaNube = validarCon(esquemaDatosDeToma);

/** Lo que llega del servidor: además de cumplir el contrato, tiene que servir aquí. */
export const VALIDADORES_DE_LA_NUBE: {
  readonly [R in keyof DatosEnLaNube]: Validador<DatosEnLaNube[R]>;
} = {
  ...VALIDADORES,
  pistas: (valor) => {
    const leida = comoPistaEnLaNube(valor);
    if (!leida.valido) return leida;
    const local = VALIDADORES.pistas(desdeLaNube('pistas', leida.datos, undefined));
    return local.valido ? leida : local;
  },
  tomas: (valor) => {
    const leida = comoTomaEnLaNube(valor);
    if (!leida.valido) return leida;
    const local = VALIDADORES.tomas(desdeLaNube('tomas', leida.datos, undefined));
    return local.valido ? leida : local;
  },
};
