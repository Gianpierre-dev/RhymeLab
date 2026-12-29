import { analizarVerso, PERFILES, type PerfilFonetico } from '../src/index';

/** Fragmentos de texto de cada sílaba, unidos con guion. */
export function silabasDe(texto: string, perfil: PerfilFonetico = PERFILES.latino): string {
  return analizarVerso(texto, perfil)
    .silabas.map((silaba) => texto.slice(silaba.inicio, silaba.fin))
    .join('-');
}

/** Fonemas de cada sílaba, unidos con guion. */
export function fonemasDe(texto: string, perfil: PerfilFonetico = PERFILES.latino): string {
  return analizarVerso(texto, perfil)
    .silabas.map((silaba) => silaba.fonemas)
    .join('-');
}

/** Fragmentos de texto de las sílabas tónicas. */
export function tonicasDe(texto: string): string[] {
  return analizarVerso(texto)
    .silabas.filter((silaba) => silaba.tonica)
    .map((silaba) => texto.slice(silaba.inicio, silaba.fin));
}

/** Conteo `gramaticales/métricas`. */
export function metricaDe(texto: string, perfil: PerfilFonetico = PERFILES.latino): string {
  const verso = analizarVerso(texto, perfil);
  return `${verso.silabasGramaticales}/${verso.silabasMetricas}`;
}
