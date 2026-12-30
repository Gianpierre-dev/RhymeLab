<script lang="ts">
  /*
   * Página pública de un enlace: no carga la cuenta, el almacén ni la sincronización.
   *
   * El token llega en el fragmento y se pasa enseguida al estado de la entrada del historial: deja
   * de verse en la barra de direcciones (y en capturas de pantalla) y recargar sigue funcionando.
   * A cambio, la dirección visible ya no sirve para compartir ni para guardar en favoritos.
   */
  import type { LetraCompartida } from '@rhymelab/contratos';
  import urlDelIndice from '@rhymelab/datos/generado/ingles.idx?url';
  import urlDelTexto from '@rhymelab/datos/generado/ingles.txt?url';
  import { crearAnalizador, type DiccionarioPronunciacion } from '@rhymelab/motor';
  import { onMount } from 'svelte';
  import { recogerToken, type EntradaConToken } from '../compartir/enlace';
  import ContenidoDeLinea from '../componentes/ContenidoDeLinea.svelte';
  import { AJUSTES_INICIALES, opcionesDeAnalisis } from '../logica/ajustes';
  import { cargarDiccionario } from '../logica/diccionario';
  import { lineasDeLetra } from '../logica/lineas-de-letra';
  import { VISTA_INICIAL } from '../logica/vista';
  import {
    ENLACE_INCOMPLETO,
    falloDeLectura,
    leerLetraCompartida,
    type FalloDeLectura,
  } from './lectura';

  type Estado =
    | { readonly fase: 'cargando' }
    | { readonly fase: 'lista'; readonly letra: LetraCompartida }
    | { readonly fase: 'fallo'; readonly fallo: FalloDeLectura };

  const analizar = crearAnalizador();
  let estado = $state.raw<Estado>({ fase: 'cargando' });
  let diccionarioIngles = $state.raw<DiccionarioPronunciacion>();
  /** Para que, si se pega otro enlace, no gane la respuesta del anterior. */
  let ultimaLectura = 0;

  const letra = $derived(estado.fase === 'lista' ? estado.letra : null);
  const lineas = $derived.by(() => {
    if (letra === null) return [];
    const { texto, perfil, rimasManuales, acentosForzados } = letra;
    const analisis = analizar(texto, {
      ...opcionesDeAnalisis({ ...AJUSTES_INICIALES, perfil }),
      diccionarioIngles,
      rimasManuales,
      acentosForzados,
    });
    return lineasDeLetra(texto, analisis, VISTA_INICIAL);
  });

  async function leer() {
    ultimaLectura += 1;
    const lectura = ultimaLectura;
    const token = recogerToken(location.hash, history.state);
    if (token === null) {
      estado = { fase: 'fallo', fallo: ENLACE_INCOMPLETO };
      return;
    }
    const entrada: EntradaConToken = { token };
    history.replaceState(entrada, '', location.pathname);
    estado = { fase: 'cargando' };
    let nuevo: Estado;
    try {
      nuevo = { fase: 'lista', letra: await leerLetraCompartida(token) };
    } catch (error) {
      nuevo = { fase: 'fallo', fallo: falloDeLectura(error) };
    }
    if (lectura === ultimaLectura) estado = nuevo;
  }

  /** Las palabras en inglés se pintan mejor con él, pero la letra se lee igual sin él. */
  async function cargarIngles() {
    try {
      const rutas = { texto: urlDelTexto, indice: urlDelIndice };
      const { diccionario } = await cargarDiccionario(
        rutas,
        (ruta) => fetch(ruta),
        () => performance.now(),
      );
      diccionarioIngles = diccionario;
    } catch (error) {
      console.warn('No se pudo cargar el diccionario de inglés.', error);
    }
  }

  async function iniciar() {
    await leer();
    if (letra !== null) await cargarIngles();
  }

  onMount(() => void iniciar());
</script>

<svelte:head>
  <title>{letra === null ? 'Letra compartida' : letra.titulo} · RhymeLab</title>
</svelte:head>
<!-- Otro enlace pegado en la misma pestaña solo cambia el fragmento. -->
<svelte:window onhashchange={() => location.hash.length > 1 && void leer()} />

<div class="mx-auto flex min-h-dvh max-w-4xl flex-col">
  <header class="flex items-center gap-3 border-b border-borde px-4 py-3">
    <img src="/logo.svg" alt="" width="28" height="28" />
    <span class="font-semibold">RhymeLab</span>
    <span class="ml-auto text-sm text-tenue">Letra compartida, solo lectura</span>
  </header>
  <main class="flex-1 py-6" aria-busy={estado.fase === 'cargando'}>
    {#if estado.fase === 'cargando'}
      <p role="status" class="px-4 text-sm text-tenue">Abriendo la letra</p>
    {:else if estado.fase === 'fallo'}
      <div role="alert" class="px-4">
        <h1 class="text-xl font-semibold">{estado.fallo.titulo}</h1>
        <p class="mt-2 text-tenue">{estado.fallo.detalle}</p>
      </div>
      {#if estado.fallo.sePuedeReintentar}
        <button type="button" class="boton mt-4 ml-4" onclick={() => void leer()}>
          Volver a intentar
        </button>
      {/if}
    {:else}
      <h1 class="px-4 text-xl font-semibold break-words">{estado.letra.titulo}</h1>
      <ol
        aria-label="Letra"
        class="mt-4 font-letra text-[clamp(1rem,0.9rem+0.4vw,1.1875rem)] leading-8 [word-spacing:normal]"
      >
        {#each lineas as linea, indice (indice)}
          <li class="flex items-baseline gap-3 px-4 sm:gap-4">
            <ContenidoDeLinea {linea} />
          </li>
        {/each}
      </ol>
    {/if}
  </main>
</div>
