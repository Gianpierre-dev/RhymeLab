import { EditorView } from '@codemirror/view';

/** Aspecto del editor, con los tokens de `tema.css`. */
export const temaDelEditor = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--color-fondo)', color: 'var(--color-texto)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': {
      fontFamily: 'var(--font-letra)',
      wordSpacing: 'normal',
      fontSize: 'clamp(1rem, 0.9rem + 0.4vw, 1.1875rem)',
      lineHeight: '2',
    },
    '.cm-content': { padding: '1rem 0 40vh', caretColor: 'var(--color-texto)' },
    '.cm-line': { padding: '0 1rem' },
    '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--color-texto)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
      { backgroundColor: 'var(--color-seleccion)' },
    '.cm-placeholder': { color: 'var(--color-tenue)' },
    '.cm-gutters': {
      border: 'none',
      borderRight: '1px solid var(--color-borde)',
      backgroundColor: 'var(--color-panel)',
      color: 'var(--color-tenue)',
    },
    '.margen .cm-gutterElement': { padding: '0 0.75rem' },
    '.margen-fila': {
      display: 'flex',
      // El conteo es más chico: comparte la línea base del número y del verso.
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: '1rem',
      fontVariantNumeric: 'tabular-nums',
    },
    '.margen-numero': { color: 'var(--color-texto)' },
    '.margen-conteo': { fontSize: '0.8em', whiteSpace: 'nowrap' },
    // En pantallas angostas, el conteo va bajo el número para dejar sitio a la letra.
    '@media (max-width: 40rem)': {
      '.cm-line': { padding: '0 0.75rem' },
      '.margen .cm-gutterElement': { padding: '0 0.375rem' },
      '.margen-fila': {
        flexDirection: 'column',
        gap: '0',
        alignItems: 'flex-end',
        fontSize: '0.75rem',
        lineHeight: '1rem',
      },
      '.margen-conteo': { fontSize: '0.6875rem' },
    },
  },
  { dark: true },
);
