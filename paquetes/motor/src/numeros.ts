const MIL = 1000;
const MILLON = 1_000_000;
/** Las cifras de más de doce dígitos se leen una por una. */
const MAXIMO_DE_DIGITOS = 12;

const MENORES_DE_TREINTA = [
  ...['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'],
  ...['diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete'],
  ...['dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés'],
  ...['veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'],
];
const DECENAS = [
  ...['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'],
];
const CENTENAS = [
  ...['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos'],
  ...['setecientos', 'ochocientos', 'novecientos'],
];

const MENORES_DE_VEINTE_EN_INGLES = [
  ...['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
  ...['eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen'],
  'nineteen',
];
const DECENAS_EN_INGLES = [
  ...['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'],
];
const ESCALAS_EN_INGLES = [
  [1_000_000_000, 'billion'],
  [MILLON, 'million'],
  [MIL, 'thousand'],
] as const;

/** Palabra en `indice` de una lista; las listas cubren todo el rango que se les pide. */
function palabra(lista: readonly string[], indice: number): string {
  return lista[indice] ?? '';
}

/** Con `apocope`, «uno» se acorta porque le sigue «mil» o «millones». */
function menorQueCien(numero: number, apocope: boolean): string[] {
  if (apocope && numero === 1) return ['un'];
  if (apocope && numero === 21) return ['veintiún'];
  if (numero < MENORES_DE_TREINTA.length) return [palabra(MENORES_DE_TREINTA, numero)];

  const decena = palabra(DECENAS, Math.floor(numero / 10));
  const unidad = numero % 10;
  return unidad === 0 ? [decena] : [decena, 'y', ...menorQueCien(unidad, apocope)];
}

function menorQueMil(numero: number, apocope: boolean): string[] {
  if (numero === 100) return ['cien'];
  if (numero < 100) return menorQueCien(numero, apocope);
  const centena = palabra(CENTENAS, Math.floor(numero / 100));
  const resto = numero % 100;
  return resto === 0 ? [centena] : [centena, ...menorQueCien(resto, apocope)];
}

function menorQueUnMillon(numero: number, apocope: boolean): string[] {
  if (numero < MIL) return menorQueMil(numero, apocope);
  const miles = Math.floor(numero / MIL);
  const resto = numero % MIL;
  return [
    ...(miles === 1 ? [] : menorQueMil(miles, true)),
    'mil',
    ...(resto === 0 ? [] : menorQueMil(resto, apocope)),
  ];
}

function enEspanol(numero: number): string[] {
  if (numero < MILLON) return menorQueUnMillon(numero, false);
  const millones = Math.floor(numero / MILLON);
  const resto = numero % MILLON;
  return [
    ...menorQueUnMillon(millones, true),
    millones === 1 ? 'millón' : 'millones',
    ...(resto === 0 ? [] : menorQueUnMillon(resto, false)),
  ];
}

function enIngles(numero: number): string[] {
  if (numero < MENORES_DE_VEINTE_EN_INGLES.length) {
    return [palabra(MENORES_DE_VEINTE_EN_INGLES, numero)];
  }
  if (numero < 100) {
    const decena = palabra(DECENAS_EN_INGLES, Math.floor(numero / 10));
    return numero % 10 === 0 ? [decena] : [decena, ...enIngles(numero % 10)];
  }

  const [valor, nombre] = ESCALAS_EN_INGLES.find(([escala]) => numero >= escala) ?? [
    100,
    'hundred',
  ];
  const resto = numero % valor;
  return [
    ...enIngles(Math.floor(numero / valor)),
    nombre,
    ...(resto === 0 ? [] : enIngles(resto)),
  ];
}

function leerDigitos(digitos: string, leer: (numero: number) => string[]): string[] {
  const conCerosIniciales = digitos.length > 1 && digitos.startsWith('0');
  if (conCerosIniciales || digitos.length > MAXIMO_DE_DIGITOS) {
    return Array.from(digitos).flatMap((digito) => leer(Number(digito)));
  }
  return leer(Number(digitos));
}

/** Palabras con las que se lee en español un número escrito con dígitos. */
export function palabrasEnEspanol(digitos: string): string[] {
  return leerDigitos(digitos, enEspanol);
}

/** Palabras con las que se lee en inglés un número escrito con dígitos. */
export function palabrasEnIngles(digitos: string): string[] {
  return leerDigitos(digitos, enIngles);
}
