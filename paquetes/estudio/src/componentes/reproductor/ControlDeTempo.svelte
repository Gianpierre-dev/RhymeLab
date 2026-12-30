<script lang="ts">
  import {
    BPM_MAS_LENTO,
    BPM_MAS_RAPIDO,
    leerBpm,
  } from '../../logica/entradas-del-reproductor';
  import { unidadDelBpm } from '../../logica/transporte';
  import type { Reproductor } from '../../reproductor.svelte';
  import CampoNumerico from './CampoNumerico.svelte';

  interface Props {
    reproductor: Reproductor;
  }

  const { reproductor }: Props = $props();

  const etiqueta = $derived(
    unidadDelBpm(reproductor.ajustes.compas).puntillo ? 'BPM (negra con puntillo)' : 'BPM',
  );
  const pulsar = ({ timeStamp }: Event) => reproductor.pulsarTempo(timeStamp / 1000);
</script>

<div class="flex items-end gap-2">
  <CampoNumerico
    {etiqueta}
    valor={reproductor.ajustes.bpm}
    decimales={2}
    leer={leerBpm}
    ayuda={`De ${BPM_MAS_LENTO} a ${BPM_MAS_RAPIDO}`}
    alCambiar={(bpm: number) => reproductor.ajustar({ bpm })}
  />
  <!-- Cuenta al presionar, no al soltar. Un clic sin puntero viene del teclado. -->
  <button
    type="button"
    class="boton touch-manipulation"
    onpointerdown={pulsar}
    onclick={(evento) => evento.detail === 0 && pulsar(evento)}
  >
    Tap Tempo
  </button>
  {#if reproductor.pista}
    <button type="button" class="boton" onclick={() => reproductor.detectar()}>Detectar</button>
  {/if}
</div>
