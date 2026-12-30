const PROPIO = "'self'";

/**
 * Lo que el navegador puede cargar y con quién se puede conectar la aplicación.
 * Cada excepción a «solo lo propio» responde a algo que la aplicación usa.
 */
export function politicaDeContenido(origenDelAlmacenamiento: string | undefined) {
  return {
    defaultSrc: [PROPIO],
    // Signalsmith Stretch compila su WebAssembly en la página y en el hilo de audio.
    scriptSrc: [PROPIO, "'wasm-unsafe-eval'"],
    workerSrc: [PROPIO],
    // CodeMirror escribe sus estilos en el documento, y los componentes usan el atributo `style`.
    styleSrc: [PROPIO, "'unsafe-inline'"],
    imgSrc: [PROPIO, 'data:', 'blob:'],
    fontSrc: [PROPIO],
    // Las tomas recién grabadas se escuchan desde la memoria.
    mediaSrc: [PROPIO, 'blob:'],
    // Las pistas y las tomas suben y bajan directo al almacenamiento, con URL prefirmadas.
    connectSrc: origenDelAlmacenamiento ? [PROPIO, origenDelAlmacenamiento] : [PROPIO],
    objectSrc: ["'none'"],
    baseUri: [PROPIO],
    formAction: [PROPIO],
    frameAncestors: [PROPIO],
  };
}
