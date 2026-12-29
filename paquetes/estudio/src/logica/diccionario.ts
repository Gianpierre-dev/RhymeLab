import { crearDiccionarioCompacto, type DiccionarioPronunciacion } from '@rhymelab/motor';

export interface RutasDelDiccionario {
  readonly texto: string;
  readonly indice: string;
}

export interface DiccionarioCargado {
  readonly diccionario: DiccionarioPronunciacion;
  /** Trabajo en el hilo principal después de la descarga. */
  readonly milisegundos: number;
}

type Pedir = (ruta: string) => Promise<Response>;

async function descargar(ruta: string, pedir: Pedir): Promise<ArrayBuffer> {
  const respuesta = await pedir(ruta);
  if (!respuesta.ok) throw new Error(`No se pudo descargar ${ruta}: ${respuesta.status}`);
  // Un servidor de una sola página responde su HTML cuando el archivo no existe.
  if (respuesta.headers.get('content-type')?.startsWith('text/html')) {
    throw new Error(`En ${ruta} hay una página en lugar del diccionario`);
  }
  return respuesta.arrayBuffer();
}

/** Descarga los dos archivos del diccionario y lo deja listo para consultar. */
export async function cargarDiccionario(
  rutas: RutasDelDiccionario,
  pedir: Pedir,
  ahora: () => number,
): Promise<DiccionarioCargado> {
  const [texto, indice] = await Promise.all([
    descargar(rutas.texto, pedir),
    descargar(rutas.indice, pedir),
  ]);

  const inicio = ahora();
  const diccionario = crearDiccionarioCompacto({
    // Un byte por carácter, para que el índice sirva como posición en el texto.
    texto: new TextDecoder('latin1').decode(texto),
    indice: new Uint32Array(indice),
  });
  return { diccionario, milisegundos: ahora() - inicio };
}
