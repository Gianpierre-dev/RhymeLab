<script lang="ts">
  import type { Estudio } from '../estudio.svelte';

  interface Props {
    estudio: Estudio;
  }

  const { estudio }: Props = $props();

  const cantidad = $derived(estudio.fragmentos.length);
  const guia = $derived.by(() => {
    if (cantidad === 0) return 'Selecciona un fragmento de la letra para empezar.';
    if (estudio.puedeMarcar) return `${cantidad} fragmentos elegidos.`;
    if (!estudio.haySeleccion) return 'Fragmento sumado. Selecciona otro que rime con él.';
    return 'Súmalo y selecciona otro. También puedes usar Ctrl + clic (Cmd en Mac).';
  });
</script>

<section aria-label="Rima manual" class="flex flex-col gap-3">
  <h2 class="text-sm font-semibold">Rima manual</h2>
  <p class="text-sm text-tenue">{guia}</p>
  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="boton boton-principal"
      disabled={!estudio.puedeMarcar}
      onclick={() => estudio.marcarRima()}
    >
      Marcar como rima
    </button>
    <button
      type="button"
      class="boton"
      disabled={!estudio.haySeleccion}
      onclick={() => estudio.apartarSeleccion()}
    >
      Sumar fragmento
    </button>
    {#if estudio.puedeQuitar}
      <button type="button" class="boton" onclick={() => estudio.quitarRima()}>Quitar rima</button>
    {/if}
    {#if estudio.cantidadApartados > 0}
      <button type="button" class="boton" onclick={() => estudio.descartarFragmentos()}>
        Descartar fragmentos
      </button>
    {/if}
  </div>
</section>
