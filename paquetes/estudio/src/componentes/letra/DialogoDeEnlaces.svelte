<script lang="ts">
  import type { EnlaceCompartido } from '@rhymelab/contratos';
  import { onMount, tick } from 'svelte';
  import {
    situacionDeEnlace,
    urlDeEnlace,
    vencimientoEn,
    type SituacionDeEnlace,
  } from '../../compartir/enlace';
  import type { PropsDeDialogoDeLetra } from '../../logica/dialogos-de-letra';
  import { fechaYHora } from '../../logica/fechas';
  import { crearEnlace, listarEnlaces, revocarEnlace } from '../../red/letras-en-la-nube';
  import { mensajeDeError } from '../../red/mensajes';
  import BotonConConfirmacion from '../BotonConConfirmacion.svelte';
  import Dialogo from '../Dialogo.svelte';

  interface EnlaceNuevo {
    readonly id: string;
    readonly url: string;
  }

  const { cuenta, letra, alCerrar }: PropsDeDialogoDeLetra = $props();
  const id = $props.id();

  const VENCIMIENTOS = [
    { dias: null, texto: 'No vence' },
    { dias: 1, texto: 'En 1 día' },
    { dias: 7, texto: 'En 7 días' },
    { dias: 30, texto: 'En 30 días' },
  ] as const;
  const SITUACIONES: Readonly<Record<SituacionDeEnlace, string>> = {
    activo: 'Activo',
    vencido: 'Vencido',
    revocado: 'Revocado',
  };

  let abierto = $state(true);
  let ocupado = $state(true);
  let dias = $state<(typeof VENCIMIENTOS)[number]['dias']>(null);
  let enlaces = $state.raw<readonly EnlaceCompartido[] | null>(null);
  let ahora = $state(Date.now());
  const filas = $derived(
    enlaces?.map((enlace) => ({ enlace, situacion: situacionDeEnlace(enlace, ahora) })) ?? null,
  );
  /** Solo se conoce al crearlo: al cerrar el diálogo ya no se puede volver a ver. */
  let nuevo = $state.raw<EnlaceNuevo | null>(null);
  let error = $state('');
  let aviso = $state('');
  let campoDeUrl = $state<HTMLInputElement>();

  async function hacer(tarea: () => Promise<void>) {
    ocupado = true;
    error = '';
    aviso = '';
    try {
      await tarea();
    } catch (falla) {
      error = mensajeDeError(falla);
    } finally {
      ocupado = false;
    }
  }

  async function pedirLista() {
    enlaces = await listarEnlaces(letra.id);
    ahora = Date.now();
  }

  /** El enlace muestra lo que hay en la cuenta: primero se sube lo último que se escribió. */
  const subirTodo = () => cuenta.ponerAlDia();

  onMount(() => {
    void hacer(async () => {
      await subirTodo();
      await pedirLista();
    });
  });

  function crear(evento: SubmitEvent) {
    evento.preventDefault();
    if (ocupado) return;
    void hacer(async () => {
      await subirTodo();
      const { enlace, token } = await crearEnlace(letra.id, vencimientoEn(dias, Date.now()));
      nuevo = { id: enlace.id, url: urlDeEnlace(location.origin, token) };
      await tick();
      campoDeUrl?.select();
      await pedirLista();
      aviso = 'Enlace creado. Cópialo ahora: no se vuelve a mostrar.';
    });
  }

  async function copiar() {
    if (nuevo === null) return;
    try {
      await navigator.clipboard.writeText(nuevo.url);
      aviso = 'Enlace copiado.';
    } catch {
      campoDeUrl?.select();
      aviso = 'El navegador no dejó copiarlo. Ya está seleccionado: cópialo con el teclado.';
    }
  }

  function revocar(enlaceId: string) {
    void hacer(async () => {
      await revocarEnlace(enlaceId);
      if (nuevo?.id === enlaceId) nuevo = null;
      await pedirLista();
      aviso = 'Enlace revocado. Quien lo abra ya no verá la letra.';
      await tick();
      // Su botón ya no está.
      document.getElementById(`${id}-enlaces`)?.focus();
    });
  }
</script>

<Dialogo
  bind:abierto
  titulo="Compartir la letra"
  descripcion={`Quien tenga el enlace podrá leer «${letra.titulo}» como esté en ese momento, sin cuenta y sin editarla.`}
  alAbrir={() => document.getElementById(`${id}-vence`)?.focus()}
  {alCerrar}
>
  <form {id} onsubmit={crear}>
    <label for="{id}-vence" class="mb-2 block text-sm font-semibold">Vencimiento</label>
    <select id="{id}-vence" class="campo" bind:value={dias}>
      {#each VENCIMIENTOS as opcion (opcion.dias)}
        <option value={opcion.dias}>{opcion.texto}</option>
      {/each}
    </select>
  </form>

  {#if nuevo}
    <div class="mt-4">
      <label for="{id}-url" class="mb-2 block text-sm font-semibold">Enlace nuevo</label>
      <div class="flex gap-2">
        <input
          bind:this={campoDeUrl}
          id="{id}-url"
          class="campo min-w-0"
          readonly
          value={nuevo.url}
          onfocus={() => campoDeUrl?.select()}
        />
        <button type="button" class="boton shrink-0" onclick={() => void copiar()}>Copiar</button>
      </div>
    </div>
  {/if}
  <p role="status" class="mt-3 text-sm empty:hidden">{aviso}</p>
  <p role="alert" class="mt-3 text-sm text-aviso empty:hidden">{error}</p>

  <h3 id="{id}-enlaces" tabindex="-1" class="mt-6 mb-2 text-sm font-semibold">
    Enlaces de esta letra
  </h3>
  {#if filas === null}
    <p class="text-sm text-tenue">
      {ocupado ? 'Cargando los enlaces' : 'No se pudieron cargar los enlaces.'}
    </p>
  {:else}
    <ul aria-labelledby="{id}-enlaces" class="flex flex-col gap-3">
      {#each filas as { enlace, situacion } (enlace.id)}
        <li class="flex flex-wrap items-center gap-2 border-t border-borde pt-3">
          <div class="mr-auto min-w-0 text-sm">
            <p>
              <span class={situacion === 'activo' ? 'font-semibold' : 'text-tenue'}>
                {SITUACIONES[situacion]}
              </span>{enlace.id === nuevo?.id ? ', recién creado' : ''}
            </p>
            <p class="text-xs text-tenue">
              Creado el {fechaYHora(enlace.creadoEn)}.
              {#if situacion === 'revocado' && enlace.revocadoEn !== null}
                Revocado el {fechaYHora(enlace.revocadoEn)}.
              {:else if enlace.venceEn !== null}
                {situacion === 'vencido' ? 'Venció' : 'Vence'} el {fechaYHora(enlace.venceEn)}.
              {:else}
                No vence.
              {/if}
            </p>
          </div>
          {#if situacion === 'activo'}
            <BotonConConfirmacion
              texto="Revocar"
              etiqueta={`Revocar el enlace creado el ${fechaYHora(enlace.creadoEn)}`}
              confirmacion="Sí, revocar"
              desactivado={ocupado}
              alConfirmar={() => revocar(enlace.id)}
            />
          {/if}
        </li>
      {:else}
        <li class="text-sm text-tenue">Aquí aparecerán los enlaces que crees para esta letra.</li>
      {/each}
    </ul>
  {/if}
  {#snippet pie()}
    <button type="submit" form={id} class="boton boton-principal" disabled={ocupado}>
      {ocupado ? 'Un momento' : 'Crear enlace'}
    </button>
  {/snippet}
</Dialogo>
