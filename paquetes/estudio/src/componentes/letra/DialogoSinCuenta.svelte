<script lang="ts">
  import type { PropsDeDialogoDeLetra } from '../../logica/dialogos-de-letra';
  import Dialogo from '../Dialogo.svelte';

  const { cuenta, letra, alCerrar }: PropsDeDialogoDeLetra = $props();

  const TEXTOS = {
    historial: {
      titulo: 'Historial de la letra',
      descripcion: 'El historial requiere una cuenta.',
      detalle:
        'Las versiones anteriores se guardan en tu cuenta cada vez que tu letra se sincroniza, y desde aquí podrás verlas y restaurarlas.',
    },
    compartir: {
      titulo: 'Compartir la letra',
      descripcion: 'Compartir requiere una cuenta.',
      detalle:
        'Quien abre un enlace lee la letra desde tu cuenta. Sin ella, tu letra solo existe en este navegador.',
    },
  } as const;

  let abierto = $state(true);
  let vaALaCuenta = false;
  const textos = $derived(TEXTOS[letra.tipo]);

  function irALaCuenta() {
    vaALaCuenta = true;
    abierto = false;
  }

  /** Primero el foco vuelve a su lugar: es a donde regresa al cerrar el diálogo de la cuenta. */
  function cerrar() {
    alCerrar();
    if (vaALaCuenta) cuenta.dialogoAbierto = true;
  }
</script>

<Dialogo
  bind:abierto
  titulo={textos.titulo}
  descripcion={textos.descripcion}
  alCerrar={cerrar}
>
  <p class="text-sm">{textos.detalle}</p>
  {#snippet pie()}
    <button type="button" class="boton" onclick={() => (abierto = false)}>Ahora no</button>
    <button type="button" class="boton boton-principal" onclick={irALaCuenta}>
      Ingresar o crear cuenta
    </button>
  {/snippet}
</Dialogo>
