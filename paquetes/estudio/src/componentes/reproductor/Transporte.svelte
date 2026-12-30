<script lang="ts">
  import type { PosicionMusical } from '../../logica/planificador';
  import type { Reproductor } from '../../reproductor.svelte';

  interface Props {
    reproductor: Reproductor;
    posicion: PosicionMusical;
  }

  const { reproductor, posicion }: Props = $props();

  const pulsos = $derived(reproductor.ajustes.compas.pulsos);
</script>

<div class="flex items-center gap-2">
  <button
    type="button"
    class="boton px-2.5!"
    aria-label="Volver al inicio"
    title="Volver al inicio"
    onclick={() => reproductor.volverAlInicio()}
  >
    <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true">
      <path d="M5 5h2.5v14H5zM19 5v14L9 12z" />
    </svg>
  </button>
  <button
    type="button"
    class="boton boton-principal w-32"
    disabled={reproductor.cargandoPista}
    onclick={() => (reproductor.sonando ? reproductor.detener() : void reproductor.reproducir())}
  >
    <svg viewBox="0 0 24 24" class="size-4" fill="currentColor" aria-hidden="true">
      <path d={reproductor.sonando ? 'M5 5h14v14H5z' : 'M6 4v16l14-8z'} />
    </svg>
    {reproductor.sonando ? 'Detener' : 'Reproducir'}
  </button>
</div>

<div class="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
  <p class="min-w-16 font-letra text-xl sm:text-2xl leading-none tabular-nums" title="Compás y pulso">
    <span class="sr-only">Compás y pulso:</span>
    {posicion.compas + 1}<span class="text-tenue">.{posicion.pulso + 1}</span>
  </p>
  <!-- Una luz por pulso; la del primero es más alta. -->
  <div class="flex max-w-40 items-end gap-1 overflow-hidden" aria-hidden="true">
    {#each { length: pulsos }, pulso (pulso)}
      <span
        class={[
          'w-2 rounded-xs',
          pulso === 0 ? 'h-3.5 sm:h-5' : 'h-2 sm:h-3.5',
          reproductor.sonando && pulso === posicion.pulso ? 'bg-activo' : 'bg-borde',
        ]}
      ></span>
    {/each}
  </div>
</div>
