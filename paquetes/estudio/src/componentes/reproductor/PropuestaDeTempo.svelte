<script lang="ts">
  import { dobleDeBpm, mitadDeBpm, type DeteccionDeTempo } from '@rhymelab/ritmo';
  import {
    BPM_MAS_LENTO,
    BPM_MAS_RAPIDO,
    formatear,
  } from '../../logica/entradas-del-reproductor';
  import type { Reproductor } from '../../reproductor.svelte';

  interface Props {
    reproductor: Reproductor;
    propuesta: DeteccionDeTempo;
  }

  const { reproductor, propuesta }: Props = $props();

  const CONFIANZA_BAJA = 0.3;

  function cambiarBpm(cambio: (bpm: number) => number) {
    reproductor.propuesta = { ...propuesta, bpm: cambio(propuesta.bpm) };
  }
</script>

<section
  aria-label="Tempo detectado"
  class="flex flex-wrap items-center gap-2 rounded border border-control bg-realce px-3 py-2"
>
  <p role="status" class="mr-auto text-sm">
    Tempo detectado: <strong class="tabular-nums">{formatear(propuesta.bpm, 2)} BPM</strong>, con el
    primer golpe en {formatear(propuesta.primerTiempo, 2)} s.
    {#if propuesta.confianza < CONFIANZA_BAJA}
      La pista no marca un pulso claro: compruébalo.
    {/if}
  </p>
  <button
    type="button"
    class="boton"
    disabled={propuesta.bpm / 2 < BPM_MAS_LENTO}
    onclick={() => cambiarBpm(mitadDeBpm)}
  >
    Mitad
  </button>
  <button
    type="button"
    class="boton"
    disabled={propuesta.bpm * 2 > BPM_MAS_RAPIDO}
    onclick={() => cambiarBpm(dobleDeBpm)}
  >
    Doble
  </button>
  <button type="button" class="boton" onclick={() => (reproductor.propuesta = null)}>
    Descartar
  </button>
  <button
    type="button"
    class="boton boton-principal"
    onclick={() => reproductor.confirmarPropuesta()}
  >
    Usar este tempo
  </button>
</section>
