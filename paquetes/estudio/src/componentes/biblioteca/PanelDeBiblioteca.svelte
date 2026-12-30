<script lang="ts">
  import { LIMITES } from '@rhymelab/contratos';
  import type { CopiaLocal, ResumenDeLetra, ResumenDeLibreta } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import BotonDeIcono from './BotonDeIcono.svelte';
  import FilaDeLetra from './FilaDeLetra.svelte';
  import DialogoDePedido from './DialogoDePedido.svelte';
  import type { Pedido } from './dialogos';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    id: string;
    /** Una letra quedó abierta en el editor. */
    alAbrir: () => void;
  }

  const { copia, cuenta, id, alAbrir }: Props = $props();

  /** Lo escrito en el buscador; mientras haya algo, los resultados ocupan el lugar de la lista. */
  let buscado = $state('');
  let pedido = $state.raw<Pedido | null>(null);
  let abierto = $state(false);
  let botonDeLibreta = $state<HTMLButtonElement>();
  let abridor: HTMLElement | null = null;

  const letrasDe = (libreta: ResumenDeLibreta) =>
    copia.letras.filter(({ libretaId }) => libretaId === libreta.id);

  function pedir(nuevo: Pedido) {
    abridor = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pedido = nuevo;
    abierto = true;
  }

  /** Lo que abrió el diálogo pudo borrarse. */
  function devolverFoco() {
    if (abridor?.isConnected) abridor.focus();
    else botonDeLibreta?.focus();
  }

  async function avisarSiAbre(resultado: Promise<boolean>): Promise<boolean> {
    const sePudo = await resultado;
    if (sePudo) alAbrir();
    return sePudo;
  }

  function crearLibreta() {
    pedir({
      tipo: 'nombre',
      titulo: 'Nueva libreta',
      descripcion: 'Agrupa letras que comparten el mismo diccionario de pronunciaciones.',
      etiqueta: 'Nombre de la libreta',
      inicial: '',
      accion: 'Crear libreta',
      alAceptar: (nombre) => copia.crearLibreta(nombre),
    });
  }

  function crearLetra(libreta: ResumenDeLibreta) {
    pedir({
      tipo: 'nombre',
      titulo: 'Nueva letra',
      descripcion: `Se guardará en «${libreta.nombre}».`,
      etiqueta: 'Título de la letra',
      inicial: '',
      accion: 'Crear letra',
      alAceptar: (titulo) => avisarSiAbre(copia.crearLetra(libreta.id, titulo)),
    });
  }

  function renombrarLibreta(libreta: ResumenDeLibreta) {
    pedir({
      tipo: 'nombre',
      titulo: 'Renombrar libreta',
      descripcion: `Ahora se llama «${libreta.nombre}».`,
      etiqueta: 'Nombre de la libreta',
      inicial: libreta.nombre,
      accion: 'Guardar nombre',
      alAceptar: (nombre) => copia.renombrarLibreta(libreta.id, nombre),
    });
  }

  function renombrarLetra(letra: ResumenDeLetra) {
    pedir({
      tipo: 'nombre',
      titulo: 'Renombrar letra',
      descripcion:
        `Ahora se llama «${letra.titulo}».` +
        (letra.esCopia ? ' Al guardar el título deja de marcarse como copia en conflicto.' : ''),
      etiqueta: 'Título de la letra',
      inicial: letra.titulo,
      accion: 'Guardar título',
      alAceptar: (titulo) => copia.renombrarLetra(letra.id, titulo),
    });
  }

  function borrarLibreta(libreta: ResumenDeLibreta) {
    const cantidad = letrasDe(libreta).length;
    const letras = cantidad === 1 ? 'su letra, con sus tomas' : `sus ${cantidad} letras, con sus tomas`;
    pedir({
      tipo: 'borrado',
      titulo: 'Borrar libreta',
      descripcion: `Vas a borrar «${libreta.nombre}».`,
      consecuencia:
        `Se borrará con ${cantidad === 0 ? 'su diccionario' : `su diccionario y ${letras}`}. ` +
        'No se puede deshacer.',
      accion: 'Borrar libreta',
      alAceptar: () => copia.borrarLibreta(libreta.id),
    });
  }

  function borrarLetra(letra: ResumenDeLetra) {
    pedir({
      tipo: 'borrado',
      titulo: 'Borrar letra',
      descripcion: `Vas a borrar «${letra.titulo}».`,
      consecuencia:
        'Se borrará con sus rimas manuales, sus acentos y sus tomas. No se puede deshacer.',
      accion: 'Borrar letra',
      alAceptar: () => copia.borrarLetra(letra.id),
    });
  }
</script>

<aside
  {id}
  aria-label="Libretas y letras"
  class="flex min-h-0 flex-1 flex-col bg-panel lg:w-72 lg:flex-none lg:border-r lg:border-borde"
>
  <div class="flex items-center justify-between gap-3 border-b border-borde px-4 py-3">
    <h2 class="font-semibold">Libretas</h2>
    <button bind:this={botonDeLibreta} type="button" class="boton" onclick={crearLibreta}>
      Nueva libreta
    </button>
  </div>

  <search class="border-b border-borde px-4 py-3">
    <label for="{id}-buscar" class="mb-1 block text-xs text-tenue">Buscar en tus letras</label>
    <input
      id="{id}-buscar"
      type="search"
      class="campo"
      autocomplete="off"
      maxlength={LIMITES.textoDeBusqueda}
      bind:value={buscado}
    />
  </search>

  {#if buscado.trim() !== ''}
    {#await import('./ResultadosDeBusqueda.svelte')}
      <p class="px-4 py-3 text-sm text-tenue">Cargando la búsqueda</p>
    {:then { default: ResultadosDeBusqueda }}
      <ResultadosDeBusqueda
        {copia}
        {cuenta}
        {buscado}
        alElegir={(letraId: string) => void avisarSiAbre(copia.abrir(letraId))}
      />
    {:catch}
      <p role="alert" class="px-4 py-3 text-sm text-aviso">
        No se pudo cargar la búsqueda. Revisa tu conexión y vuelve a escribir.
      </p>
    {/await}
  {/if}
  <div
    class={[
      'min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 py-3',
      buscado.trim() === '' ? 'flex' : 'hidden',
    ]}
  >
    {#each copia.libretas as libreta (libreta.id)}
      <section aria-labelledby="{id}-{libreta.id}">
        <div class="flex items-center">
          <h3 id="{id}-{libreta.id}" class="mr-auto min-w-0 truncate px-2 text-sm font-semibold">
            {libreta.nombre}
          </h3>
          <BotonDeIcono
            etiqueta={`Nueva letra en ${libreta.nombre}`}
            icono="agregar"
            alPulsar={() => crearLetra(libreta)}
          />
          <BotonDeIcono
            etiqueta={`Renombrar la libreta ${libreta.nombre}`}
            icono="renombrar"
            alPulsar={() => renombrarLibreta(libreta)}
          />
          <BotonDeIcono
            etiqueta={`Borrar la libreta ${libreta.nombre}`}
            icono="borrar"
            alPulsar={() => borrarLibreta(libreta)}
          />
        </div>
        <ul>
          {#each letrasDe(libreta) as letra (letra.id)}
            <FilaDeLetra
              {letra}
              abierta={letra.id === copia.idAbierta}
              alAbrir={() => void avisarSiAbre(copia.abrir(letra.id))}
              alRenombrar={() => renombrarLetra(letra)}
              alBorrar={() => borrarLetra(letra)}
            />
          {:else}
            <li class="px-2 py-1 text-sm text-tenue">
              Aquí aparecerán las letras de esta libreta. Crea la primera con el botón +.
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <p class="px-2 text-sm text-tenue">
        Aquí aparecerán tus libretas, cada una con sus letras y su diccionario de pronunciaciones.
        Crea una para empezar a escribir.
      </p>
    {/each}
  </div>
</aside>

{#if pedido}
  {#key pedido}
    <DialogoDePedido {copia} {pedido} bind:abierto alCerrar={devolverFoco} />
  {/key}
{/if}
