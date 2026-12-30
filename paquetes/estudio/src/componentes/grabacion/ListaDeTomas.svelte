<script lang="ts">
  import type { CopiaLocal } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import type { Grabador, Toma } from '../../grabacion/grabador.svelte';
  import { VOLUMEN_MAXIMO } from '../../logica/preferencias-de-grabacion';
  import { formatearDuracion } from '../../logica/tomas';
  import type { Pedido } from '../biblioteca/dialogos';
  import DialogoDePedido from '../biblioteca/DialogoDePedido.svelte';
  import Deslizador from './Deslizador.svelte';
  import FilaDeToma from './FilaDeToma.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    grabador: Grabador;
  }

  const { copia, cuenta, grabador }: Props = $props();

  let pedido = $state.raw<Pedido | null>(null);
  let abierto = $state(false);
  let titulo = $state<HTMLHeadingElement>();
  let abridor: HTMLElement | null = null;

  const enPorcentaje = (volumen: number) => `${Math.round(volumen * 100)} %`;

  function pedirBorrado({ id, datos }: Toma) {
    abridor = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pedido = {
      tipo: 'borrado',
      titulo: 'Borrar toma',
      descripcion: `Vas a borrar una toma de ${formatearDuracion(datos.duracionSegundos)}.`,
      consecuencia: copia.conCuenta
        ? 'Se borrará tu voz grabada en todos tus dispositivos. No se puede deshacer.'
        : 'Se borrará tu voz grabada. No se puede deshacer.',
      accion: 'Borrar toma',
      alAceptar: () => grabador.borrar(id),
    };
    abierto = true;
  }

  /** Lo que abrió el diálogo desaparece junto con su toma. */
  function devolverFoco() {
    if (abridor?.isConnected) abridor.focus();
    else titulo?.focus();
  }
</script>

<section aria-labelledby="titulo-de-tomas" class="flex flex-col gap-3">
  <h2 id="titulo-de-tomas" bind:this={titulo} tabindex="-1" class="font-semibold">Tus tomas</h2>
  <div class="flex gap-4">
    <Deslizador
      etiqueta="Voz"
      texto={enPorcentaje(grabador.preferencias.volumenDeVoz)}
      valor={Math.round(grabador.preferencias.volumenDeVoz * 100)}
      minimo={0}
      maximo={VOLUMEN_MAXIMO * 100}
      paso={5}
      alCambiar={(volumen) => grabador.preferir({ volumenDeVoz: volumen / 100 })}
    />
    <Deslizador
      etiqueta="Beat"
      texto={enPorcentaje(grabador.preferencias.volumenDeBeat)}
      valor={Math.round(grabador.preferencias.volumenDeBeat * 100)}
      minimo={0}
      maximo={VOLUMEN_MAXIMO * 100}
      paso={5}
      alCambiar={(volumen) => grabador.preferir({ volumenDeBeat: volumen / 100 })}
    />
  </div>
  {#if grabador.tomas.length > 0}
    <ul class="flex flex-col gap-2">
      {#each grabador.tomas as toma (toma.id)}
        <FilaDeToma
          {grabador}
          {toma}
          respaldo={cuenta.respaldo?.get(toma.id)}
          tituloDeLetra={copia.letraAbierta?.titulo ?? ''}
          alBorrar={() => pedirBorrado(toma)}
        />
      {/each}
    </ul>
  {:else}
    <p class="text-sm text-tenue">
      Aquí aparecerán las tomas de esta letra. Los volúmenes se aplican al escuchar y al exportar.
    </p>
  {/if}
</section>

{#if pedido}
  {#key pedido}
    <DialogoDePedido {copia} {pedido} bind:abierto alCerrar={devolverFoco} />
  {/key}
{/if}
