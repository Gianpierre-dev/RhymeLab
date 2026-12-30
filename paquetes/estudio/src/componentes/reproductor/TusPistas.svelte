<script lang="ts">
  import { untrack } from 'svelte';
  import type { CopiaLocal } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import type { PistaDeBiblioteca, PistaGuardada } from '../../reproductor-guardado';
  import { reproductor } from '../../reproductor.svelte';
  import type { Pedido } from '../biblioteca/dialogos';
  import DialogoDePedido from '../biblioteca/DialogoDePedido.svelte';
  import FilaDePista from './FilaDePista.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    biblioteca: PistaGuardada;
  }

  const { copia, cuenta, biblioteca }: Props = $props();
  const id = $props.id();

  let pistas = $state.raw<readonly PistaDeBiblioteca[]>([]);
  let pedido = $state.raw<Pedido | null>(null);
  let abierto = $state(false);
  let titulo = $state<HTMLHeadingElement>();
  let abridor: HTMLElement | null = null;

  async function leer() {
    try {
      pistas = await biblioteca.listar();
    } catch (error) {
      copia.informar('No se pudieron leer tus pistas.', error);
    }
  }

  $effect(() => {
    // También si llegan de otro dispositivo o si cambia su rejilla.
    if (copia.novedadesDeArchivos >= 0) untrack(() => void leer());
  });

  function pedirBorrado({ id: pistaId, datos }: PistaDeBiblioteca) {
    abridor = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pedido = {
      tipo: 'borrado',
      titulo: 'Eliminar pista',
      descripcion: `Vas a eliminar «${datos.nombre}».`,
      consecuencia:
        'Se eliminará de tu cuenta y de todos tus dispositivos. Tus tomas se conservan. No se puede deshacer.',
      accion: 'Eliminar pista',
      alAceptar: () => borrar(pistaId),
    };
    abierto = true;
  }

  /** La fila sale antes de cerrar el diálogo, para que el foco no vuelva a algo que desaparece. */
  async function borrar(pistaId: string): Promise<boolean> {
    if (!(await biblioteca.borrar(pistaId))) return false;
    await leer();
    return true;
  }

  /** Lo que abrió el diálogo desaparece junto con su pista. */
  function devolverFoco() {
    if (abridor?.isConnected) abridor.focus();
    else titulo?.focus();
  }
</script>

<section aria-labelledby="{id}-titulo" class="border-t border-borde pt-3">
  <h2 id="{id}-titulo" bind:this={titulo} tabindex="-1" class="mb-2 text-sm font-semibold">
    Tus pistas
  </h2>
  {#if pistas.length > 0}
    <ul class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {#each pistas as pista (pista.id)}
        <FilaDePista
          {pista}
          respaldo={cuenta.respaldo?.get(pista.id)}
          enUso={pista.id === copia.idDePistaAbierta}
          ocupado={reproductor.cargandoPista}
          alUsar={() => void biblioteca.abrir(pista.id)}
          alBorrar={() => pedirBorrado(pista)}
        />
      {/each}
    </ul>
  {:else}
    <p class="text-sm text-tenue">
      Aquí aparecerán las pistas que cargues en cualquiera de tus dispositivos.
    </p>
  {/if}
</section>

{#if pedido}
  {#key pedido}
    <DialogoDePedido {copia} {pedido} bind:abierto alCerrar={devolverFoco} />
  {/key}
{/if}
