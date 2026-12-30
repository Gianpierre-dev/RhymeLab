<script lang="ts">
  import type { Estudio } from '../estudio.svelte';
  import EstadoDelIngles from './EstadoDelIngles.svelte';

  interface Props {
    estudio: Estudio;
    idDeControles: string;
    controlesAbiertos: boolean;
    beatAbierto: boolean;
  }

  let {
    estudio,
    idDeControles,
    controlesAbiertos = $bindable(),
    beatAbierto = $bindable(),
  }: Props = $props();
</script>

{#snippet flecha(trazo: string)}
  <svg
    viewBox="0 0 24 24"
    class="size-5"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d={trazo} />
  </svg>
{/snippet}

<header class="flex flex-wrap items-center gap-2 border-b border-borde bg-panel px-3 py-2 sm:px-4">
  <img src="/logo.svg" alt="" width="28" height="28" />
  <!-- En pantallas angostas el estado va bajo el nombre, para que todo quepa en una fila. -->
  <div class="mr-auto flex flex-col sm:flex-row sm:items-center sm:gap-4">
    <span class="font-semibold tracking-tight">RhymeLab</span>
    <EstadoDelIngles {estudio} />
  </div>
  <button
    type="button"
    class="boton px-2.5!"
    aria-label="Deshacer"
    title="Deshacer"
    disabled={!estudio.puedeDeshacer}
    onclick={() => estudio.deshacer()}
  >
    {@render flecha('M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3')}
  </button>
  <button
    type="button"
    class="boton px-2.5!"
    aria-label="Rehacer"
    title="Rehacer"
    disabled={!estudio.puedeRehacer}
    onclick={() => estudio.rehacer()}
  >
    {@render flecha('m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3')}
  </button>
  <button
    type="button"
    class="boton lg:hidden"
    aria-expanded={controlesAbiertos}
    aria-controls={idDeControles}
    onclick={() => (controlesAbiertos = !controlesAbiertos)}
  >
    Ajustes
  </button>
  <button
    type="button"
    class={['boton', beatAbierto && 'boton-principal']}
    aria-expanded={beatAbierto}
    onclick={() => (beatAbierto = !beatAbierto)}
  >
    Beat
  </button>
</header>
