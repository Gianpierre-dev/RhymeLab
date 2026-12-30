<script lang="ts">
  import { esquemaIngreso, esquemaRegistro } from '@rhymelab/contratos';
  import { tick, untrack } from 'svelte';
  import { validarFormulario } from '../../cuenta/formulario';
  import type { Credenciales } from '../../cuenta/acceso';
  import { erroresDeFormulario, type ErroresDeFormulario } from '../../red/mensajes';

  interface Props {
    id: string;
    modo: 'registro' | 'ingreso';
    /** Email con el que se había ingresado. */
    emailInicial: string;
    enviando: boolean;
    alEnviar: (credenciales: Credenciales) => Promise<void>;
  }

  let { id, modo, emailInicial, enviando = $bindable(), alEnviar }: Props = $props();

  const SIN_ERRORES: ErroresDeFormulario = { general: '', campos: {} };

  const valores = $state({ nombre: '', email: untrack(() => emailInicial), contrasena: '' });
  let errores = $state.raw(SIN_ERRORES);
  let formulario = $state<HTMLFormElement>();

  const campos = $derived([
    ...(modo === 'registro'
      ? [{ nombre: 'nombre', etiqueta: 'Nombre', tipo: 'text', autocompletar: 'name' } as const]
      : []),
    { nombre: 'email', etiqueta: 'Email', tipo: 'email', autocompletar: 'email' } as const,
    {
      nombre: 'contrasena',
      etiqueta: 'Contraseña',
      tipo: 'password',
      autocompletar: modo === 'registro' ? 'new-password' : 'current-password',
    } as const,
  ]);

  function leerCredenciales(): Credenciales | ErroresDeFormulario {
    const { nombre, email, contrasena } = valores;
    if (modo === 'registro') {
      const leido = validarFormulario(esquemaRegistro, { nombre, email, contrasena });
      return 'campos' in leido ? leido : { ruta: '/api/registro', datos: leido.datos };
    }
    const leido = validarFormulario(esquemaIngreso, { email, contrasena });
    return 'campos' in leido ? leido : { ruta: '/api/ingreso', datos: leido.datos };
  }

  async function mostrarErrores(nuevos: ErroresDeFormulario) {
    errores = nuevos;
    await tick();
    formulario?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }

  async function enviar(evento: SubmitEvent) {
    evento.preventDefault();
    if (enviando) return;
    const credenciales = leerCredenciales();
    if ('campos' in credenciales) {
      await mostrarErrores(credenciales);
      return;
    }
    errores = SIN_ERRORES;
    enviando = true;
    try {
      await alEnviar(credenciales);
      valores.contrasena = '';
    } catch (error) {
      await mostrarErrores(erroresDeFormulario(error));
    } finally {
      enviando = false;
    }
  }
</script>

<form
  bind:this={formulario}
  {id}
  onsubmit={(evento) => void enviar(evento)}
  novalidate
  class="flex flex-col gap-4"
>
  {#each campos as campo (campo.nombre)}
    <div>
      <label for="{id}-{campo.nombre}" class="mb-1.5 block text-sm font-semibold">
        {campo.etiqueta}
      </label>
      <input
        id="{id}-{campo.nombre}"
        class="campo"
        type={campo.tipo}
        autocomplete={campo.autocompletar}
        autocapitalize={campo.nombre === 'nombre' ? 'words' : 'none'}
        spellcheck="false"
        aria-invalid={campo.nombre in errores.campos}
        aria-describedby="{id}-{campo.nombre}-ayuda {id}-{campo.nombre}-error"
        bind:value={valores[campo.nombre]}
      />
      <p id="{id}-{campo.nombre}-ayuda" class="mt-1.5 text-xs text-tenue empty:hidden"
        >{modo === 'registro' && campo.nombre === 'contrasena' ? 'Al menos 8 caracteres.' : ''}</p
      >
      <p id="{id}-{campo.nombre}-error" role="alert" class="mt-1.5 text-sm text-aviso empty:hidden"
        >{errores.campos[campo.nombre]}</p
      >
    </div>
  {/each}
  <p role="alert" class="text-sm text-aviso empty:hidden">{errores.general}</p>
</form>
