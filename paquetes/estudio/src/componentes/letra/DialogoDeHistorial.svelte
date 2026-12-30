<script lang="ts">
  import type { ResumenDeVersion, VersionDeLetra } from '@rhymelab/contratos';
  import { onMount, tick } from 'svelte';
  import { restaurar, type DesenlaceDeRestauracion } from '../../historial/restaurar';
  import type { PropsDeDialogoDeLetra } from '../../logica/dialogos-de-letra';
  import { fechaYHora } from '../../logica/fechas';
  import { leerVersion, listarVersiones, pedirRestauracion } from '../../red/letras-en-la-nube';
  import { mensajeDeError } from '../../red/mensajes';
  import Dialogo from '../Dialogo.svelte';

  const { copia, cuenta, letra, alCerrar }: PropsDeDialogoDeLetra = $props();
  const id = $props.id();

  let abierto = $state(true);
  let confirmando = $state(false);
  let ocupado = $state(true);
  let versiones = $state.raw<readonly ResumenDeVersion[] | null>(null);
  let elegida = $state.raw<VersionDeLetra | null>(null);
  let error = $state('');
  let aviso = $state('');

  /** Una tarea a la vez: mientras corre, los botones esperan. */
  async function hacer(tarea: () => Promise<void>) {
    ocupado = true;
    error = '';
    try {
      await tarea();
    } catch (falla) {
      error = mensajeDeError(falla);
    } finally {
      ocupado = false;
    }
  }

  const pedirLista = async () => {
    versiones = await listarVersiones(letra.id);
  };

  onMount(() => {
    void hacer(async () => {
      // Lo recién escrito también debe contar; si no se puede subir, el historial se ve igual.
      await cuenta.ponerAlDia().catch((falla: unknown) => {
        console.warn('No se pudo sincronizar antes de ver el historial.', falla);
      });
      await pedirLista();
    });
  });

  function verVersion(version: number) {
    aviso = '';
    void hacer(async () => {
      elegida = await leerVersion(letra.id, version);
      await tick();
      document.getElementById(`${id}-texto`)?.focus();
    });
  }

  async function volver() {
    const previa = elegida;
    elegida = null;
    error = '';
    await tick();
    const boton = document.getElementById(`${id}-version-${previa?.version ?? ''}`);
    (boton ?? document.getElementById(`${id}-cerrar`))?.focus();
  }

  function contar(desenlace: DesenlaceDeRestauracion): void {
    const demora = ' Llegará a este dispositivo cuando se sincronice.';
    switch (desenlace.estado) {
      case 'restaurada':
        aviso = `Versión restaurada. El texto anterior quedó en el historial.${desenlace.alDia ? '' : demora}`;
        return;
      case 'enCopia':
        aviso = `La letra cambió en otro dispositivo: lo restaurado quedó en una copia.${desenlace.alDia ? '' : demora}`;
        return;
      case 'eliminada':
        error = 'Esta letra ya no existe en este dispositivo.';
        return;
      case 'sinSubir':
        error = `No se restauró: antes hay que subir tus últimos cambios para no perderlos. ${desenlace.motivo}`;
    }
  }

  async function restaurarElegida() {
    const version = elegida?.version;
    const { almacen } = copia;
    confirmando = false;
    if (version === undefined || almacen === null) return;
    await hacer(async () => {
      const desenlace = await restaurar({
        ponerAlDia: () => cuenta.ponerAlDia(),
        leerLetra: () => almacen.letras.leer(letra.id),
        enviar: (versionConocida) => pedirRestauracion(letra.id, version, versionConocida),
      });
      contar(desenlace);
      if (error !== '') return;
      await volver();
      // Puede haber agregado dos versiones.
      await pedirLista();
    });
  }

  const caracteres = (cantidad: number) =>
    `${cantidad.toLocaleString('es')} ${cantidad === 1 ? 'carácter' : 'caracteres'}`;
</script>

<Dialogo
  bind:abierto
  titulo={elegida === null ? 'Historial de la letra' : `Versión del ${fechaYHora(elegida.creadoEn)}`}
  descripcion={elegida === null
    ? `Versiones guardadas de «${letra.titulo}», de la más reciente a la más antigua.`
    : `«${elegida.titulo}», solo para leer.`}
  {alCerrar}
>
  <p role="status" class="mb-3 text-sm empty:hidden">{aviso}</p>
  <p role="alert" class="mb-3 text-sm text-aviso empty:hidden">{error}</p>
  {#if elegida !== null}
    <!-- Con `tabindex` recibe el foco al abrirse y se puede leer con las flechas. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      id="{id}-texto"
      role="region"
      aria-label="Texto de la versión"
      tabindex="0"
      class="font-letra leading-7 break-words whitespace-pre-wrap [word-spacing:normal]"
    >{elegida.texto === '' ? 'Esta versión está vacía.' : elegida.texto}</div>
  {:else if versiones === null}
    <p class="text-sm text-tenue">{ocupado ? 'Cargando el historial' : 'No hay nada que mostrar.'}</p>
  {:else}
    <ol class="flex flex-col gap-1">
      {#each versiones as { version, titulo, creadoEn, caracteres: cantidad } (version)}
        <li>
          <button
            id="{id}-version-{version}"
            type="button"
            class="flex w-full flex-wrap items-baseline gap-x-3 rounded px-3 py-2 text-left hover:bg-realce"
            aria-disabled={ocupado}
            onclick={() => !ocupado && verVersion(version)}
          >
            <span class="font-medium">{fechaYHora(creadoEn)}</span>
            <span class="min-w-0 flex-1 truncate text-sm text-tenue">{titulo}</span>
            <span class="text-xs text-tenue">{caracteres(cantidad)}</span>
          </button>
        </li>
      {:else}
        <li class="text-sm text-tenue">
          Aquí aparecerán las versiones anteriores de esta letra a medida que la escribas.
        </li>
      {/each}
    </ol>
  {/if}
  {#snippet pie()}
    {#if elegida !== null}
      <button type="button" class="boton" disabled={ocupado} onclick={() => void volver()}>
        Volver a la lista
      </button>
      <button
        id="{id}-restaurar"
        type="button"
        class="boton boton-principal"
        disabled={ocupado}
        onclick={() => (confirmando = true)}
      >
        {ocupado ? 'Restaurando' : 'Restaurar esta versión'}
      </button>
    {:else}
      {#if versiones === null && !ocupado}
        <button type="button" class="boton" onclick={() => void hacer(pedirLista)}>
          Volver a intentar
        </button>
      {/if}
      <button
        id="{id}-cerrar"
        type="button"
        class="boton boton-principal"
        onclick={() => (abierto = false)}
      >
        Listo
      </button>
    {/if}
  {/snippet}
</Dialogo>

<Dialogo
  bind:abierto={confirmando}
  titulo="Restaurar versión"
  descripcion={`«${letra.titulo}» volverá al texto de esta versión.`}
  alCerrar={() => document.getElementById(`${id}-restaurar`)?.focus()}
>
  <p class="text-sm">
    El texto actual no se pierde: quedará en el historial. Las rimas y los acentos que marcaste a
    mano se conservan solo donde los dos textos coinciden.
  </p>
  {#snippet pie()}
    <button type="button" class="boton" onclick={() => (confirmando = false)}>Cancelar</button>
    <button type="button" class="boton boton-principal" onclick={() => void restaurarElegida()}>
      Restaurar
    </button>
  {/snippet}
</Dialogo>
