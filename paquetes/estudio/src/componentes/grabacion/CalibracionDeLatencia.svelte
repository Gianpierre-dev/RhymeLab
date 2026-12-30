<script lang="ts">
  import type { Grabador } from '../../grabacion/grabador.svelte';
  import { formatear } from '../../logica/entradas-del-reproductor';
  import { AJUSTE_MAXIMO, latenciaTotal } from '../../logica/preferencias-de-grabacion';
  import Deslizador from './Deslizador.svelte';

  interface Props {
    grabador: Grabador;
  }

  const { grabador }: Props = $props();

  const enMilisegundos = (segundos: number) => Math.round(segundos * 1000);
  const { latenciaEstimada } = $derived(grabador.preferencias);
  const ajuste = $derived(enMilisegundos(grabador.preferencias.ajusteDeLatencia));
  const total = $derived(enMilisegundos(latenciaTotal(grabador.preferencias)));
</script>

<section aria-labelledby="titulo-de-latencia" class="flex flex-col gap-2">
  <h2 id="titulo-de-latencia" class="font-semibold">Latencia</h2>
  <p class="text-sm text-tenue">
    Si tu voz suena tarde respecto al beat, sube el ajuste. Si suena temprano, bájalo. Se guarda en
    este dispositivo.
  </p>
  <Deslizador
    etiqueta="Ajuste"
    texto={`${ajuste > 0 ? '+' : ''}${formatear(ajuste, 0)} ms`}
    valor={ajuste}
    minimo={-AJUSTE_MAXIMO * 1000}
    maximo={AJUSTE_MAXIMO * 1000}
    paso={1}
    alCambiar={(milisegundos) => grabador.preferir({ ajusteDeLatencia: milisegundos / 1000 })}
  />
  <p class="text-sm tabular-nums">
    {#if latenciaEstimada === null}
      <span class="text-tenue">El navegador la estima al terminar tu primera toma.</span>
    {:else}
      <span class="text-tenue">Estimada:</span>
      {enMilisegundos(latenciaEstimada)} ms.
      <span class="text-tenue">Total:</span>
      {total} ms.
    {/if}
  </p>
</section>
