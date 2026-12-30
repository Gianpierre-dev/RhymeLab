<script lang="ts">
  import {
    LIMITES,
    MODOS_DE_ENTRENAMIENTO,
    type DatosDeEstimulo,
    type ModoDeEntrenamiento,
  } from '@rhymelab/contratos';
  import { untrack } from 'svelte';
  import type { RegistroLocal } from '../../almacen/tipos';
  import type { CopiaLocal } from '../../copia-local.svelte';
  import { BANCOS } from '../../entrenador/bancos';
  import { NOMBRES_DE_MODO } from '../../entrenador/modos';
  import { unirBanco } from '../../entrenador/rotacion';
  import BotonConConfirmacion from '../BotonConConfirmacion.svelte';
  import Dialogo from '../Dialogo.svelte';

  interface Props {
    copia: CopiaLocal;
    /** El que está elegido en el entrenador. */
    modo: ModoDeEntrenamiento;
    abierto: boolean;
    alCerrar: () => void;
  }

  let { copia, modo, abierto = $bindable(), alCerrar }: Props = $props();
  const id = $props.id();

  let elegido = $state<ModoDeEntrenamiento>(untrack(() => modo));
  let todos = $state.raw<readonly RegistroLocal<DatosDeEstimulo>[]>([]);
  let texto = $state('');
  let editado = $state<string | null>(null);
  let ocupado = $state(false);
  let error = $state('');
  let aviso = $state('');
  let campo = $state<HTMLInputElement>();

  const propios = $derived(
    todos
      .filter(({ datos }) => datos.modo === elegido)
      .toSorted((uno, otro) => uno.datos.texto.localeCompare(otro.datos.texto, 'es')),
  );

  async function leer() {
    try {
      todos = (await copia.almacen?.estimulos.listar()) ?? [];
    } catch (falla) {
      console.error('No se pudieron leer los estímulos.', falla);
      error = 'No se pudieron leer tus estímulos.';
    }
  }

  function limpiar() {
    texto = '';
    editado = null;
    error = '';
  }

  $effect(() => {
    if (!abierto) return;
    untrack(() => {
      elegido = modo;
      aviso = '';
      limpiar();
    });
  });
  $effect(() => {
    // También si llegan de otro dispositivo con el diálogo abierto.
    if (abierto && copia.novedadesDeEntrenamiento >= 0) untrack(() => void leer());
  });

  function yaEsta(nuevo: string): boolean {
    const otros = propios.filter((propio) => propio.id !== editado).map(({ datos }) => datos.texto);
    const banco = unirBanco(BANCOS[elegido], otros);
    return unirBanco(banco, [nuevo]).length === banco.length;
  }

  async function guardar(evento: SubmitEvent) {
    evento.preventDefault();
    if (ocupado) return;
    const limpio = texto.trim();
    aviso = '';
    error = limpio === '' ? 'Escribe un estímulo.' : '';
    if (error === '' && yaEsta(limpio)) error = 'Ese estímulo ya está en este modo.';
    if (error !== '') {
      campo?.focus();
      return;
    }
    ocupado = true;
    const seGuardo = await copia.guardarEstimulo(editado ?? crypto.randomUUID(), {
      modo: elegido,
      texto: limpio,
    });
    ocupado = false;
    if (!seGuardo) {
      error = copia.error;
      return;
    }
    const mensaje = editado === null ? 'Estímulo agregado.' : 'Estímulo guardado.';
    limpiar();
    aviso = mensaje;
    await leer();
    campo?.focus();
  }

  function editar({ id: estimuloId, datos }: RegistroLocal<DatosDeEstimulo>) {
    editado = estimuloId;
    texto = datos.texto;
    error = '';
    aviso = '';
    campo?.focus();
  }

  async function eliminar(estimuloId: string) {
    aviso = '';
    if (!(await copia.borrarEstimulo(estimuloId))) {
      error = copia.error;
      return;
    }
    if (editado === estimuloId) limpiar();
    await leer();
    aviso = 'Estímulo eliminado.';
    // Su botón ya no está.
    campo?.focus();
  }
</script>

<Dialogo
  bind:abierto
  titulo="Mis estímulos"
  descripcion="Se suman al banco de cada modo y salen mezclados con los demás desde la próxima sesión."
  alAbrir={() => campo?.focus()}
  {alCerrar}
>
  <label for="{id}-modo" class="mb-2 block text-sm font-semibold">Modo</label>
  <select id="{id}-modo" class="campo" bind:value={elegido} onchange={limpiar}>
    {#each MODOS_DE_ENTRENAMIENTO as opcion (opcion)}
      <option value={opcion}>{NOMBRES_DE_MODO[opcion]}</option>
    {/each}
  </select>

  <form {id} class="mt-4" onsubmit={(evento) => void guardar(evento)} novalidate>
    <label for="{id}-texto" class="mb-2 block text-sm font-semibold">
      {editado === null ? 'Estímulo nuevo' : 'Editar estímulo'}
    </label>
    <input
      bind:this={campo}
      id="{id}-texto"
      class="campo"
      autocomplete="off"
      maxlength={LIMITES.textoDeEstimulo}
      placeholder={`Por ejemplo: ${BANCOS[elegido][0] ?? ''}`}
      aria-describedby="{id}-error"
      aria-invalid={error !== ''}
      bind:value={texto}
    />
    <p id="{id}-error" role="alert" class="mt-2 text-sm text-aviso empty:hidden">{error}</p>
    <p role="status" class="mt-2 text-sm empty:hidden">{aviso}</p>
  </form>

  <h3 id="{id}-lista" class="mt-6 mb-2 text-sm font-semibold">
    Tuyos en {NOMBRES_DE_MODO[elegido]}
  </h3>
  <ul aria-labelledby="{id}-lista" class="flex flex-col gap-2">
    {#each propios as estimulo (estimulo.id)}
      <li class="flex flex-wrap items-center gap-2 border-t border-borde pt-2">
        <span class="mr-auto min-w-0 break-words">{estimulo.datos.texto}</span>
        <button
          type="button"
          class="boton"
          aria-label={`Editar ${estimulo.datos.texto}`}
          onclick={() => editar(estimulo)}
        >
          Editar
        </button>
        <BotonConConfirmacion
          texto="Eliminar"
          etiqueta={`Eliminar ${estimulo.datos.texto}`}
          confirmacion="Sí, eliminar"
          alConfirmar={() => void eliminar(estimulo.id)}
        />
      </li>
    {:else}
      <li class="text-sm text-tenue">Aquí aparecerán los estímulos que agregues a este modo.</li>
    {/each}
  </ul>
  {#snippet pie()}
    {#if editado !== null}
      <button type="button" class="boton" onclick={limpiar}>Cancelar edición</button>
    {/if}
    <button type="submit" form={id} class="boton boton-principal" disabled={ocupado}>
      {editado === null ? 'Agregar' : 'Guardar cambios'}
    </button>
  {/snippet}
</Dialogo>
