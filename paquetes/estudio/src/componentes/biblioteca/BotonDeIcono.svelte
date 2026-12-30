<script lang="ts">
  interface Props {
    /** Nombre accesible: qué hace y sobre qué. */
    etiqueta: string;
    icono: keyof typeof TRAZOS;
    alPulsar: () => void;
    desactivado?: boolean;
  }

  const { etiqueta, icono, alPulsar, desactivado = false }: Props = $props();

  const TRAZOS = {
    agregar: 'M12 5v14M5 12h14',
    renombrar: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    historial: 'M4 5v5h5M4.6 10a8 8 0 1 1-.4 4M12 8v4l3 2',
    compartir: 'M9.5 14.5l5-5M11 7l2-2a4.2 4.2 0 0 1 6 6l-2 2M13 17l-2 2a4.2 4.2 0 0 1-6-6l2-2',
    borrar: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  } as const;
</script>

<button
  type="button"
  class="grid size-9 shrink-0 place-items-center rounded text-tenue enabled:hover:bg-realce enabled:hover:text-texto disabled:cursor-not-allowed disabled:opacity-50"
  aria-label={etiqueta}
  title={etiqueta}
  disabled={desactivado}
  onclick={alPulsar}
>
  <svg
    viewBox="0 0 24 24"
    class="size-4"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d={TRAZOS[icono]} />
  </svg>
</button>
