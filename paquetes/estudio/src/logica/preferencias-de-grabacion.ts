/** Lo de la grabación que depende de este dispositivo: sus parlantes y su micrófono. */
export interface PreferenciasDeGrabacion {
  /** Segundos, según el navegador en la última grabación; `null` si todavía no hubo. */
  readonly latenciaEstimada: number | null;
  /** Segundos que el usuario suma a la estimada. */
  readonly ajusteDeLatencia: number;
  readonly volumenDeVoz: number;
  readonly volumenDeBeat: number;
  /** Compases que espera cada letra, por identificador. */
  readonly desfases: Readonly<Record<string, number>>;
}

export const PREFERENCIAS_INICIALES: PreferenciasDeGrabacion = {
  latenciaEstimada: null,
  ajusteDeLatencia: 0,
  volumenDeVoz: 1,
  volumenDeBeat: 1,
  desfases: {},
};

/** Segundos, hacia los dos lados. */
export const AJUSTE_MAXIMO = 0.3;
export const VOLUMEN_MAXIMO = 1.5;
/** Compases, hacia los dos lados. */
export const DESFASE_MAXIMO = 256;

function enRango(valor: unknown, minimo: number, maximo: number): valor is number {
  return typeof valor === 'number' && valor >= minimo && valor <= maximo;
}

const esDesfase = (valor: unknown): valor is number =>
  Number.isInteger(valor) && enRango(valor, -DESFASE_MAXIMO, DESFASE_MAXIMO);

function leerDesfases(guardados: unknown): Record<string, number> {
  if (typeof guardados !== 'object' || guardados === null) return {};
  return Object.fromEntries(
    Object.entries(guardados).filter((entrada): entrada is [string, number] =>
      esDesfase(entrada[1]),
    ),
  );
}

/** Cada valor que no sirve vuelve al inicial, sin arrastrar a los demás. */
export function leerPreferencias(guardadas: unknown): PreferenciasDeGrabacion {
  if (typeof guardadas !== 'object' || guardadas === null) return PREFERENCIAS_INICIALES;
  const { latenciaEstimada, ajusteDeLatencia, volumenDeVoz, volumenDeBeat, desfases } =
    guardadas as Partial<Record<keyof PreferenciasDeGrabacion, unknown>>;
  const leerVolumen = (volumen: unknown) => (enRango(volumen, 0, VOLUMEN_MAXIMO) ? volumen : 1);
  return {
    latenciaEstimada: enRango(latenciaEstimada, 0, Number.MAX_VALUE) ? latenciaEstimada : null,
    ajusteDeLatencia: enRango(ajusteDeLatencia, -AJUSTE_MAXIMO, AJUSTE_MAXIMO) ? ajusteDeLatencia : 0,
    volumenDeVoz: leerVolumen(volumenDeVoz),
    volumenDeBeat: leerVolumen(volumenDeBeat),
    desfases: leerDesfases(desfases),
  };
}

/** La que se aplica a las tomas nuevas. */
export function latenciaTotal(preferencias: PreferenciasDeGrabacion): number {
  return (preferencias.latenciaEstimada ?? 0) + preferencias.ajusteDeLatencia;
}
