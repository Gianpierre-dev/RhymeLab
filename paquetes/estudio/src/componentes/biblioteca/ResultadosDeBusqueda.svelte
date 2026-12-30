<script lang="ts">
  /*
   * Con cuenta busca en el servidor, que tiene todas las letras. Sin cuenta, o sin red, busca en la
   * copia de este dispositivo con las mismas reglas: la app funciona primero en local.
   */
  import { onDestroy, untrack } from 'svelte';
  import { ConsultaDeLetras, type EstadoDeBusqueda } from '../../busqueda/consulta-de-letras';
  import { buscarEnLetras } from '../../busqueda/en-local';
  import type { CopiaLocal } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import { buscarEnLaCuenta } from '../../red/letras-en-la-nube';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    buscado: string;
    alElegir: (letraId: string) => void;
  }

  const { copia, cuenta, buscado, alElegir }: Props = $props();

  let estado = $state.raw<EstadoDeBusqueda>({ fase: 'inicio' });

  async function buscarAqui(texto: string, desde: number) {
    const letras = (await copia.almacen?.letras.listar()) ?? [];
    return buscarEnLetras(letras, texto, desde);
  }

  const crearConsulta = (conCuenta: boolean) =>
    new ConsultaDeLetras({
      enServidor: conCuenta ? buscarEnLaCuenta : null,
      enLocal: buscarAqui,
      alCambiar: (nuevo) => (estado = nuevo),
    });
  const consulta = untrack(() => crearConsulta(cuenta.usuario !== null));

  $effect(() => {
    const texto = buscado;
    untrack(() => consulta.escribir(texto));
  });
  onDestroy(() => consulta.cancelar());

  const nombreDeLibreta = (libretaId: string) =>
    copia.libretas.find(({ id }) => id === libretaId)?.nombre ?? '';

  const contar = (cantidad: number, hayMas: boolean) =>
    `${hayMas ? 'Primeras ' : ''}${cantidad} ${cantidad === 1 ? 'letra' : 'letras'}`;
</script>

<div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 py-3">
  <p role="status" class="px-2 text-xs text-tenue">
    {#if estado.fase === 'lista'}
      {#if estado.resultados.length === 0}
        Ninguna letra contiene «{estado.texto}». Se buscan palabras completas.
      {:else}
        {contar(estado.resultados.length, estado.hayMas)} con «{estado.texto}».
      {/if}
      {#if estado.enEsteDispositivo && cuenta.usuario !== null}
        Sin conexión con tu cuenta: se buscó solo en este dispositivo.
      {/if}
    {:else if estado.fase !== 'error'}
      Buscando
    {/if}
  </p>
  {#if estado.fase === 'error'}
    <p role="alert" class="px-2 text-sm text-aviso">{estado.motivo}</p>
  {:else if estado.fase === 'lista'}
    <ul aria-label="Resultados de la búsqueda" class="flex flex-col gap-1">
      {#each estado.resultados as { id, titulo, libretaId, fragmento } (id)}
        <li>
          <button
            type="button"
            class={[
              'w-full rounded px-2 py-2 text-left hover:bg-realce',
              id === copia.idAbierta && 'bg-seleccion',
            ]}
            aria-current={id === copia.idAbierta ? 'true' : undefined}
            onclick={() => alElegir(id)}
          >
            <span class="block truncate text-sm font-semibold">{titulo}</span>
            <span class="block truncate text-xs text-tenue">{nombreDeLibreta(libretaId)}</span>
            <span class="mt-1 block text-sm break-words text-tenue">
              {#each fragmento as { texto, resaltado }, orden (orden)}{#if resaltado}<mark
                    class="rounded-xs bg-activo px-0.5 text-sobre-activo">{texto}</mark
                  >{:else}{texto}{/if}{/each}
            </span>
          </button>
        </li>
      {/each}
    </ul>
    <p role="alert" class="px-2 text-sm text-aviso empty:hidden">{estado.fallo}</p>
    {#if estado.hayMas}
      <button
        type="button"
        class="boton mx-2 shrink-0"
        aria-disabled={estado.cargandoMas}
        onclick={() => void consulta.verMas()}
      >
        {estado.cargandoMas ? 'Cargando más' : 'Ver más resultados'}
      </button>
    {/if}
  {/if}
</div>
