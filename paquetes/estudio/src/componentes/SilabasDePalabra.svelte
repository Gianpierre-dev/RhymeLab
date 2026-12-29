<script lang="ts">
  import type { Estudio } from '../estudio.svelte';
  import type { DetalleDePalabra } from '../logica/palabra';

  interface Props {
    estudio: Estudio;
    palabra: DetalleDePalabra;
  }

  const { estudio, palabra }: Props = $props();
  const id = $props.id();

  const esAtona = $derived(palabra.silabas.every(({ tonica }) => !tonica));
  const esNumero = $derived(palabra.lectura === 'numero');
</script>

<div>
  <h3 id="{id}-titulo" class="text-sm font-semibold">Sílabas y acento</h3>
  <p class="mt-1 text-sm text-tenue">Elige la sílaba que lleva el acento.</p>
  <div role="group" aria-labelledby="{id}-titulo" class="mt-3 flex flex-wrap gap-1.5">
    {#each palabra.silabas as silaba, indice (indice)}
      <button
        type="button"
        aria-pressed={silaba.tonica}
        class={[
          'flex min-h-12 min-w-12 flex-col items-center justify-center rounded border px-2.5 py-1 font-letra',
          silaba.tonica
            ? 'border-activo bg-activo font-bold text-sobre-activo'
            : 'border-control hover:bg-realce',
        ]}
        onclick={() => estudio.acentuar(palabra, indice)}
      >
        <span>{silaba.fonemas}</span>
        {#if !esNumero && silaba.texto !== ''}
          <span class={['text-xs font-normal', !silaba.tonica && 'text-tenue']}>
            {silaba.texto}
          </span>
        {/if}
      </button>
    {/each}
    <button
      type="button"
      aria-pressed={esAtona}
      class={[
        'min-h-12 rounded border px-2.5 text-sm',
        esAtona
          ? 'border-activo bg-activo font-semibold text-sobre-activo'
          : 'border-control hover:bg-realce',
      ]}
      onclick={() => estudio.acentuar(palabra, null)}
    >
      Sin acento
    </button>
  </div>
  <!-- Siempre presente: si desapareciera al usarlo, se perdería el foco. -->
  <button
    type="button"
    class="mt-3 min-h-9 text-sm underline underline-offset-4 aria-disabled:cursor-default aria-disabled:text-tenue aria-disabled:no-underline"
    aria-disabled={!estudio.tieneAcentoForzado}
    onclick={() => estudio.tieneAcentoForzado && estudio.quitarAcento(palabra)}
  >
    {estudio.tieneAcentoForzado ? 'Volver al acento automático' : 'Acento automático'}
  </button>
</div>
