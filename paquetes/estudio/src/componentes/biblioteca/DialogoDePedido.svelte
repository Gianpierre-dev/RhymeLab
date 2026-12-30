<script lang="ts">
  import type { CopiaLocal } from '../../copia-local.svelte';
  import Dialogo from '../Dialogo.svelte';
  import type { Pedido } from './dialogos';
  import FormularioDeNombre from './FormularioDeNombre.svelte';

  interface Props {
    copia: CopiaLocal;
    pedido: Pedido;
    abierto: boolean;
    alCerrar: () => void;
  }

  let { copia, pedido, abierto = $bindable(), alCerrar }: Props = $props();
  const id = $props.id();
  let campo = $state<HTMLInputElement>();
  let errorAlBorrar = $state('');

  async function cerrarSiSePudo(resultado: Promise<boolean>): Promise<string | null> {
    if (!(await resultado)) return copia.error;
    abierto = false;
    return null;
  }

  async function nombrar(nombre: string): Promise<string | null> {
    return pedido.tipo === 'nombre' ? cerrarSiSePudo(pedido.alAceptar(nombre)) : null;
  }

  async function borrar() {
    if (pedido.tipo !== 'borrado') return;
    errorAlBorrar = (await cerrarSiSePudo(pedido.alAceptar())) ?? '';
  }
</script>

<Dialogo
  bind:abierto
  titulo={pedido.titulo}
  descripcion={pedido.descripcion}
  alAbrir={pedido.tipo === 'nombre' ? () => campo?.select() : undefined}
  {alCerrar}
>
  {#if pedido.tipo === 'nombre'}
    <FormularioDeNombre
      {id}
      etiqueta={pedido.etiqueta}
      inicial={pedido.inicial}
      alGuardar={nombrar}
      bind:campo
    />
  {:else}
    <p class="text-sm">{pedido.consecuencia}</p>
    <p role="alert" class="mt-2 text-sm text-aviso empty:hidden">{errorAlBorrar}</p>
  {/if}
  {#snippet pie()}
    <button type="button" class="boton" onclick={() => (abierto = false)}>Cancelar</button>
    {#if pedido.tipo === 'nombre'}
      <button type="submit" form={id} class="boton boton-principal">{pedido.accion}</button>
    {:else}
      <button type="button" class="boton boton-principal" onclick={() => void borrar()}>
        {pedido.accion}
      </button>
    {/if}
  {/snippet}
</Dialogo>
