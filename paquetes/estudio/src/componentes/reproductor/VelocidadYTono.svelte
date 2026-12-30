<script lang="ts">
  import { bpmEfectivo } from '@rhymelab/ritmo';
  import { formatear } from '../../logica/entradas-del-reproductor';
  import { necesitaEstirar } from '../../logica/transporte';
  import type { Reproductor } from '../../reproductor.svelte';

  interface Props {
    reproductor: Reproductor;
  }

  const { reproductor }: Props = $props();
  const id = $props.id();

  const { velocidad, tono, bpm } = $derived(reproductor.ajustes);
  const textoDeVelocidad = $derived(`${Math.round(velocidad * 100)} %`);
  const textoDeTono = $derived(`${tono > 0 ? '+' : ''}${tono} semitonos`);
</script>

<div class="flex flex-wrap items-end gap-x-4 gap-y-2">
  <div class="flex flex-col gap-1">
    <label for="{id}-velocidad" class="text-xs text-tenue">
      Velocidad <span class="text-texto tabular-nums">{textoDeVelocidad}</span>
      <span class="tabular-nums">({formatear(bpmEfectivo(bpm, velocidad), 1)} BPM)</span>
    </label>
    <input
      id="{id}-velocidad"
      type="range"
      class="h-10 w-44 accent-activo"
      min="50"
      max="200"
      step="5"
      value={Math.round(velocidad * 100)}
      aria-valuetext={textoDeVelocidad}
      oninput={({ currentTarget }) =>
        reproductor.ajustar({ velocidad: currentTarget.valueAsNumber / 100 })}
    />
  </div>
  <div class="flex flex-col gap-1">
    <label for="{id}-tono" class="text-xs text-tenue">
      Tono <span class="text-texto tabular-nums">{textoDeTono}</span>
    </label>
    <input
      id="{id}-tono"
      type="range"
      class="h-10 w-36 accent-activo"
      min="-12"
      max="12"
      step="1"
      value={tono}
      aria-valuetext={textoDeTono}
      oninput={({ currentTarget }) => reproductor.ajustar({ tono: currentTarget.valueAsNumber })}
    />
  </div>
  <button
    type="button"
    class="boton"
    disabled={!necesitaEstirar(reproductor.ajustes)}
    onclick={() => reproductor.ajustar({ velocidad: 1, tono: 0 })}
  >
    {reproductor.cargandoEstirador ? 'Cargando' : 'Original'}
  </button>
</div>
