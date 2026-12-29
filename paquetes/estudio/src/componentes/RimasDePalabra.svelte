<script lang="ts">
  import type { TramoRima } from '@rhymelab/motor';
  import { aspectoDeGrupo } from '../logica/colores';

  interface Props {
    tramos: readonly TramoRima[];
  }

  const { tramos }: Props = $props();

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
      {#each tramos as tramo (tramo.inicio)}
        <li class="flex flex-wrap items-baseline gap-x-2">
          <span
            class={[
              'rima px-1 font-letra',
              `rima-linea-${aspectoDeGrupo(tramo.idGrupo).linea}`,
              `rima-${tramo.coincidencia}`,
            ]}
            style:--color-rima="var(--color-grupo-{aspectoDeGrupo(tramo.idGrupo).color})"
          >
            {tramo.esqueleto}
          </span>
          <span>Grupo {tramo.idGrupo}</span>
          <span class="text-tenue">{describir(tramo)}</span>
        </li>
      {/each}
    </ul>
  {/if}
</div>
