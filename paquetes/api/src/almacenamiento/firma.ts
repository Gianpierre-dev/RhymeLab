/*
 * AWS Signature V4 por consulta, para URL prefirmadas de un almacenamiento
 * compatible con S3. Sin red ni reloj propios.
 * https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
 */

const ALGORITMO = 'AWS4-HMAC-SHA256';
const SERVICIO = 's3';
const CIERRE = 'aws4_request';
/** El contenido no se firma: quien emite la URL todavía no lo conoce. */
const SIN_RESUMEN = 'UNSIGNED-PAYLOAD';

export interface CredencialesDeFirma {
  readonly region: string;
  readonly claveDeAcceso: string;
  readonly claveSecreta: string;
}

export interface PeticionAFirmar {
  readonly metodo: 'GET' | 'PUT' | 'HEAD' | 'DELETE';
  /** Sin barra final. */
  readonly origen: string;
  /** Sin codificar, con su barra inicial. */
  readonly ruta: string;
  readonly consulta?: Readonly<Record<string, string>>;
  /** Con el nombre en minúsculas. Quien use la URL debe enviarlas idénticas. */
  readonly cabeceras?: Readonly<Record<string, string>>;
  /** Cuánto dura la URL. */
  readonly segundos: number;
}

const codificador = new TextEncoder();

/** RFC 3986: `encodeURIComponent` deja pasar cinco signos que la norma codifica. */
function codificar(texto: string): string {
  return encodeURIComponent(texto).replace(
    /[!'()*]/g,
    (signo) => `%${signo.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

const codificarRuta = (ruta: string) => ruta.split('/').map(codificar).join('/');

/** Compara textos ya codificados, que solo tienen caracteres ASCII. */
function comparar(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Ordenada por nombre codificado y, a igualdad, por valor. */
function codificarConsulta(consulta: Readonly<Record<string, string>>): string {
  return Object.entries(consulta)
    .map(([nombre, valor]) => [codificar(nombre), codificar(valor)] as const)
    .sort(([a, valorA], [b, valorB]) => comparar(a, b) || comparar(valorA, valorB))
    .map(([nombre, valor]) => `${nombre}=${valor}`)
    .join('&');
}

function enHexadecimal(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function resumir(texto: string): Promise<string> {
  return enHexadecimal(await crypto.subtle.digest('SHA-256', codificador.encode(texto)));
}

type Clave = ArrayBuffer | Uint8Array<ArrayBuffer>;

async function autenticar(clave: Clave, texto: string): Promise<ArrayBuffer> {
  const algoritmo = { name: 'HMAC', hash: 'SHA-256' };
  const importada = await crypto.subtle.importKey('raw', clave, algoritmo, false, ['sign']);
  return crypto.subtle.sign('HMAC', importada, codificador.encode(texto));
}

/** Clave que solo sirve para ese día, esa región y este servicio. */
async function derivarClave(claveSecreta: string, dia: string, region: string) {
  let clave: Clave =codificador.encode(`AWS4${claveSecreta}`);
  for (const parte of [dia, region, SERVICIO, CIERRE]) clave = await autenticar(clave, parte);
  return clave;
}

export async function firmarUrl(
  { region, claveDeAcceso, claveSecreta }: CredencialesDeFirma,
  { metodo, origen, ruta, consulta = {}, cabeceras = {}, segundos }: PeticionAFirmar,
  ahora: Date,
): Promise<string> {
  const fecha = ahora.toISOString().replace(/[-:]|\.\d+/g, '');
  const dia = fecha.slice(0, 8);
  const alcance = [dia, region, SERVICIO, CIERRE].join('/');

  const firmadas = Object.entries({ ...cabeceras, host: new URL(origen).host }).sort(([a], [b]) =>
    comparar(a, b),
  );
  const nombres = firmadas.map(([nombre]) => nombre).join(';');
  const rutaCodificada = codificarRuta(ruta);
  const consultaCodificada = codificarConsulta({
    ...consulta,
    'X-Amz-Algorithm': ALGORITMO,
    'X-Amz-Credential': `${claveDeAcceso}/${alcance}`,
    'X-Amz-Date': fecha,
    'X-Amz-Expires': String(segundos),
    'X-Amz-SignedHeaders': nombres,
  });

  const peticionCanonica = [
    metodo,
    rutaCodificada,
    consultaCodificada,
    ...firmadas.map(([nombre, valor]) => `${nombre}:${valor.trim()}`),
    '',
    nombres,
    SIN_RESUMEN,
  ].join('\n');
  const aFirmar = [ALGORITMO, fecha, alcance, await resumir(peticionCanonica)].join('\n');
  const clave = await derivarClave(claveSecreta, dia, region);
  const firma = enHexadecimal(await autenticar(clave, aFirmar));
  return `${origen}${rutaCodificada}?${consultaCodificada}&X-Amz-Signature=${firma}`;
}
