<script lang="ts">
  import type { Loop } from '@rhymelab/ritmo';
  import { leerEntero } from '../../logica/entradas-del-reproductor';
  import { ultimoCompas } from '../../logica/transporte';
  import type { Pista, Reproductor } from '../../reproductor.svelte';
  import CampoNumerico from './CampoNumerico.svelte';

  interface Props {
    reproductor: Reproductor;
    pista: Pista;
  }

  const { reproductor, pista }: Props = $props();

  const COMPASES_MAXIMOS = 999;

  const loop = $derived(reproductor.ajustes.loop);
  /** En la interfaz los compases se cuentan desde 1. */
  const ultimo = $derived(ultimoCompas(reproductor.rejilla, pista.duracion) + 1);

  function cambiar(cambios: Partial<Loop>) {
    reproductor.ajustar({ loop: { ...loop, ...cambios } });
  }
</script>

<div class="flex items-end gap-2">
  <button
    type="button"
    class={['boton', reproductor.ajustes.loopActivo && 'boton-principal']}
    aria-pressed={reproductor.ajustes.loopActivo}
    onclick={() => reproductor.ajustar({ loopActivo: !reproductor.ajustes.loopActivo })}
  >
    Loop
  </button>
  <CampoNumerico
    etiqueta="Compases"
    valor={loop.compases}
    leer={(texto: string) => leerEntero(texto, 1, COMPASES_MAXIMOS)}
    ayuda={`De 1 a ${COMPASES_MAXIMOS}`}
    alCambiar={(compases: number) => cambiar({ compases })}
  />
  <CampoNumerico
    etiqueta="Desde el compás"
    valor={loop.compasInicial + 1}
    leer={(texto: string) => leerEntero(texto, 1, ultimo)}
    ayuda={`De 1 a ${ultimo}`}
    alCambiar={(compas: number) => cambiar({ compasInicial: compas - 1 })}
  />
</div>
