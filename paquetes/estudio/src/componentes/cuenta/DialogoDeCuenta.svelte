<script lang="ts">
  import type { CopiaLocal } from '../../copia-local.svelte';
  import { entrar, salir, type Credenciales } from '../../cuenta/acceso';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import { mensajeDeError } from '../../red/mensajes';
  import Dialogo from '../Dialogo.svelte';
  import FormularioDeAcceso from './FormularioDeAcceso.svelte';
  import ResumenDeCuenta from './ResumenDeCuenta.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    alCerrar: () => void;
  }

  const { copia, cuenta, alCerrar }: Props = $props();
  const id = $props.id();

  let modo = $state<'registro' | 'ingreso'>('ingreso');
  let ocupado = $state(false);
  let errorAlSalir = $state('');

  const TEXTOS = {
    registro: {
      titulo: 'Crear cuenta',
      descripcion: 'Tus letras se guardarán también en tu cuenta y las verás en otros dispositivos.',
      accion: 'Crear cuenta',
      enCurso: 'Creando la cuenta',
      pregunta: '¿Ya tienes cuenta?',
      otro: 'Ingresar',
    },
    ingreso: {
      titulo: 'Ingresar',
      descripcion: 'Lo que escribiste sin cuenta en este navegador pasará a tu cuenta.',
      accion: 'Ingresar',
      enCurso: 'Ingresando',
      pregunta: '¿Todavía no tienes cuenta?',
      otro: 'Crear cuenta',
    },
  } as const;

  const conSesion = $derived(cuenta.tieneSesion);
  const textos = $derived(TEXTOS[modo]);
  const cabecera = $derived.by(() => {
    const { usuario } = cuenta;
    if (usuario === null) return textos;
    if (conSesion) return { titulo: 'Tu cuenta', descripcion: `${usuario.nombre}, ${usuario.email}` };
    return {
      titulo: 'Ingresa de nuevo',
      descripcion: 'Tu sesión terminó. Tus letras siguen en este navegador y se subirán al ingresar.',
    };
  });

  async function ingresar(credenciales: Credenciales) {
    await entrar(credenciales, copia, cuenta);
    cuenta.dialogoAbierto = false;
  }

  async function cerrarSesion() {
    ocupado = true;
    errorAlSalir = '';
    try {
      await salir(copia, cuenta);
    } catch (error) {
      errorAlSalir = mensajeDeError(error);
      ocupado = false;
    }
  }
</script>

<Dialogo
  bind:abierto={cuenta.dialogoAbierto}
  titulo={cabecera.titulo}
  descripcion={cabecera.descripcion}
  alAbrir={() => document.getElementById(conSesion ? `${id}-sincronizar` : `${id}-email`)?.focus()}
  {alCerrar}
>
  {#if conSesion}
    <ResumenDeCuenta {cuenta} />
    <p role="alert" class="mt-3 text-sm text-aviso empty:hidden">{errorAlSalir}</p>
  {:else}
    {#key modo}
      <FormularioDeAcceso
        {id}
        {modo}
        emailInicial={cuenta.usuario?.email ?? ''}
        bind:enviando={ocupado}
        alEnviar={ingresar}
      />
    {/key}
    {#if cuenta.usuario === null}
      <p class="mt-5 text-sm text-tenue">
        {textos.pregunta}
        <button
          type="button"
          class="text-texto underline"
          disabled={ocupado}
          onclick={() => (modo = modo === 'registro' ? 'ingreso' : 'registro')}
        >
          {textos.otro}
        </button>
      </p>
    {/if}
  {/if}
  {#snippet pie()}
    {#if conSesion}
      <button
        type="button"
        class="boton"
        disabled={ocupado}
        onclick={() => void cerrarSesion()}
      >
        Salir de la cuenta
      </button>
      <button
        id="{id}-sincronizar"
        type="button"
        class="boton boton-principal"
        onclick={() => cuenta.sincronizarYa()}
      >
        Sincronizar ahora
      </button>
    {:else}
      {#if cuenta.usuario !== null}
        <button
          type="button"
          class="boton"
          disabled={ocupado}
          onclick={() => void cerrarSesion()}
        >
          Salir de la cuenta
        </button>
      {/if}
      <button type="submit" form={id} class="boton boton-principal" disabled={ocupado}>
        {ocupado ? textos.enCurso : textos.accion}
      </button>
    {/if}
  {/snippet}
</Dialogo>
