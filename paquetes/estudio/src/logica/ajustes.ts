import { PERFILES, type OpcionesAnalisis, type Tolerancia } from '@rhymelab/motor';

/** Ajustes de análisis que elige el usuario. */
export interface Ajustes {
  readonly perfil: keyof typeof PERFILES;
  readonly tolerancia: Tolerancia;
  /** Versos de distancia. */
  readonly alcance: '2' | '4' | '8' | '16' | 'todo';
}

export const AJUSTES_INICIALES: Ajustes = {
  perfil: 'latino',
  tolerancia: 'estricta',
  alcance: '4',
};

export function opcionesDeAnalisis({ perfil, tolerancia, alcance }: Ajustes): OpcionesAnalisis {
  return {
    perfil: PERFILES[perfil],
    tolerancia,
    alcanceVersos: alcance === 'todo' ? 'todo' : Number(alcance),
  };
}
