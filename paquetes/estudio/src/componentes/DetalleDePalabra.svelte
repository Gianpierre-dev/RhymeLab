<script lang="ts">
  import type { PalabraPronunciada } from '@rhymelab/motor';
  import type { Estudio } from '../estudio.svelte';
  import { aspectosDeLetra } from '../logica/marcas';
  import type { DetalleDePalabra } from '../logica/palabra';
  import Dialogo from './Dialogo.svelte';
  import FormularioDePronunciacion from './FormularioDePronunciacion.svelte';
  import RimasDePalabra from './RimasDePalabra.svelte';
  import SilabasDePalabra from './SilabasDePalabra.svelte';

  interface Props {
    estudio: Estudio;
    palabra: DetalleDePalabra;
  }

  const { estudio, palabra }: Props = $props();
  const idDeFormulario = $props.id();

  const LECTURAS = {
    espanol: 'Leída en español',
    ingles: 'Leída en inglés',
    sigla: 'Leída como sigla',
    numero: 'Leída como número',
    usuario: 'Leída con tu pronunciación',
  } as const;

  let editando = $state(false);
  let botonDeEditar = $state<HTMLButtonElement>();
</script>

<section aria-label="Palabra" class="flex flex-col gap-4">
  <div>
    <h2 class="font-letra text-2xl break-words">{palabra.texto}</h2>
    <p class="mt-1 text-sm text-tenue">{LECTURAS[palabra.lectura]}</p>
  </div>

  <SilabasDePalabra {estudio} {palabra} />
  <RimasDePalabra
    tramos={palabra.tramos}
    aspectos={aspectosDeLetra(estudio.analizada.analisis, estudio.vista)}
  />

  <div class="flex flex-wrap gap-2">
    <!-- Un número se lee con varias palabras: no tiene una entrada propia de diccionario. -->
    {#if palabra.lectura !== 'numero'}
      <button
        bind:this={botonDeEditar}
        type="button"
        class="boton"
        onclick={() => (editando = true)}
      >
        Editar pronunciación
      </button>
    {/if}
    {#if palabra.lectura === 'usuario'}
      <button
        type="button"
        class="boton"
        onclick={() => {
          estudio.quitarPronunciacion(palabra.texto);
          botonDeEditar?.focus();
        }}
      >
        Volver a la original
      </button>
    {/if}
  </div>
</section>

<Dialogo
  bind:abierto={editando}
  titulo="Editar pronunciación"
  descripcion={`Se usará cada vez que aparezca «${palabra.texto}».`}
  alCerrar={() => botonDeEditar?.focus()}
>
  <FormularioDePronunciacion
    id={idDeFormulario}
    {palabra}
    alGuardar={(entrada: PalabraPronunciada) => {
      estudio.guardarPronunciacion(entrada);
      editando = false;
    }}
  />
  {#snippet pie()}
    <button type="button" class="boton" onclick={() => (editando = false)}>Cancelar</button>
    <button type="submit" form={idDeFormulario} class="boton boton-principal">
      Guardar pronunciación
    </button>
  {/snippet}
</Dialogo>
