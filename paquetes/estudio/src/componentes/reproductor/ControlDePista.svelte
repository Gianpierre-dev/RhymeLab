<script lang="ts">
  import type { Reproductor } from '../../reproductor.svelte';

  interface Props {
    reproductor: Reproductor;
  }

  const { reproductor }: Props = $props();

  let selector = $state<HTMLInputElement>();

  function cargar(entrada: HTMLInputElement) {
    const archivo = entrada.files?.[0];
    // Se vacía para poder elegir de nuevo el mismo archivo.
    entrada.value = '';
    if (archivo !== undefined) void reproductor.cargarPista(archivo);
  }
</script>

<div class="flex min-w-0 flex-1 basis-64 items-center gap-2">
  <p class="mr-auto min-w-0 truncate text-sm lg:text-right">
    {#if reproductor.cargandoPista}
      Preparando la pista
    {:else if reproductor.pista}
      <span title={reproductor.pista.nombre}>{reproductor.pista.nombre}</span>
    {:else}
      <span class="text-tenue">Sin pista: suena un beat sintetizado</span>
    {/if}
  </p>
  <input
    bind:this={selector}
    type="file"
    accept=".mp3,.wav,.ogg"
    class="hidden"
    aria-label="Archivo de la pista"
    onchange={({ currentTarget }) => cargar(currentTarget)}
  />
  <button
    type="button"
    class="boton shrink-0"
    disabled={reproductor.cargandoPista}
    onclick={() => selector?.click()}
  >
    {reproductor.pista ? 'Cambiar pista' : 'Cargar pista'}
  </button>
  {#if reproductor.pista}
    <button type="button" class="boton shrink-0" onclick={() => reproductor.quitarPista()}>
      Quitar
    </button>
  {/if}
</div>
