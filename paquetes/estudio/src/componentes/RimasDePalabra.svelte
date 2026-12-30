<script lang="ts">
  import type { TramoRima } from '@rhymelab/motor';
  import type { AspectoDeGrupo } from '../logica/colores';
  import { decoracionDe } from '../logica/marcas';

  interface Props {
    tramos: readonly TramoRima[];
    /** Aspecto de los grupos que se ven en la letra. */
    aspectos: ReadonlyMap<number, AspectoDeGrupo>;
  }

  const { tramos, aspectos }: Props = $props();

  const filas = $derived(
    tramos.map((tramo) => {
      const aspecto = aspectos.get(tramo.idGrupo);
      return { tramo, decoracion: aspecto === undefined ? null : decoracionDe(tramo, aspecto) };
    }),
  );

  function describir({ tipo, coincidencia, origen }: TramoRima): string {
    const base = `${tipo} ${coincidencia}`;
    return origen === 'manual' ? `${base}, marcada a mano` : base;
  }
</script>

<div>
  <h3 class="text-sm font-semibold">Rimas</h3>
  {#if tramos.length === 0}
    <p class="mt-1 text-sm text-tenue">Esta palabra no rima dentro del alcance elegido.</p>
  {:else}
    <ul class="mt-2 flex flex-col gap-2 text-sm">
      {#each filas as { tramo, decoracion } (tramo.inicio)}
        <li class="flex flex-wrap items-baseline gap-x-2">
          <span class={['px-1 font-letra', decoracion?.clase]} style={decoracion?.estilo}>
            {tramo.esqueleto}
          </span>
          <span>Grupo {tramo.idGrupo}</span>
          <span class="text-tenue">
            {describir(tramo)}{decoracion === null ? ', oculta por el filtro' : ''}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</div>
