<script lang="ts">
  import type { RespuestaDeEstadisticas } from '@rhymelab/contratos';
  import { untrack } from 'svelte';
  import type { CopiaLocal } from '../../copia-local.svelte';
  import type { Cuenta } from '../../cuenta/cuenta.svelte';
  import { calcularEstadisticas } from '../../entrenador/estadisticas';
  import { pedirEstadisticas } from '../../red/letras-en-la-nube';
  import { mensajeDeError } from '../../red/mensajes';
  import Dialogo from '../Dialogo.svelte';

  interface Props {
    copia: CopiaLocal;
    cuenta: Cuenta;
    abierto: boolean;
    alCerrar: () => void;
  }

  let { copia, cuenta, abierto = $bindable(), alCerrar }: Props = $props();

  let cifras = $state.raw<RespuestaDeEstadisticas | null>(null);
  let aviso = $state('');
  let error = $state('');

  const conUnidad = (cantidad: number, unidad: string) =>
    `${cantidad.toLocaleString('es')} ${unidad}${cantidad === 1 ? '' : 's'}`;
  const tarjetas = $derived(
    cifras === null
      ? []
      : [
          { nombre: 'Sesiones', valor: cifras.sesiones.toLocaleString('es') },
          { nombre: 'Tiempo entrenado', valor: conUnidad(cifras.minutos, 'minuto') },
          { nombre: 'Racha actual', valor: conUnidad(cifras.rachaActual, 'día') },
          { nombre: 'Mejor racha', valor: conUnidad(cifras.mejorRacha, 'día') },
        ],
  );

  async function calcularAqui(zona: string): Promise<RespuestaDeEstadisticas> {
    await copia.guardarTodo();
    const sesiones = (await copia.almacen?.sesiones.listar()) ?? [];
    const datos = sesiones.map((sesion) => sesion.datos);
    return calcularEstadisticas(datos, new Date(), zona);
  }

  async function calcular(zona: string): Promise<RespuestaDeEstadisticas> {
    if (cuenta.usuario === null) return calcularAqui(zona);
    try {
      // La sesión recién terminada también cuenta.
      await cuenta.ponerAlDia();
      return await pedirEstadisticas(zona);
    } catch (falla) {
      const locales = await calcularAqui(zona);
      aviso = `Calculadas solo con las sesiones de este dispositivo. ${mensajeDeError(falla)}`;
      return locales;
    }
  }

  async function cargar() {
    cifras = null;
    aviso = '';
    error = '';
    try {
      cifras = await calcular(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch (falla) {
      console.error('No se pudieron calcular las estadísticas.', falla);
      error = 'No se pudieron calcular tus estadísticas. Cierra y vuelve a intentarlo.';
    }
  }

  $effect(() => {
    if (abierto) untrack(() => void cargar());
  });
</script>

<Dialogo
  bind:abierto
  titulo="Estadísticas de entrenamiento"
  descripcion="La racha cuenta los días seguidos con al menos una sesión."
  {alCerrar}
>
  <p role="alert" class="text-sm text-aviso empty:hidden">{error}</p>
  {#if cifras === null}
    <p role="status" class="text-sm text-tenue">{error === '' ? 'Calculando' : ''}</p>
  {:else}
    <dl class="grid grid-cols-2 gap-3">
      {#each tarjetas as { nombre, valor } (nombre)}
        <div class="flex flex-col-reverse justify-end rounded border border-borde bg-fondo p-3">
          <dt class="text-xs text-tenue">{nombre}</dt>
          <dd class="text-xl font-semibold tabular-nums">{valor}</dd>
        </div>
      {/each}
    </dl>
    {#if cifras.sesiones === 0}
      <p class="mt-3 text-sm text-tenue">Termina tu primera sesión para empezar una racha.</p>
    {/if}
    <p role="status" class="mt-3 text-sm text-tenue empty:hidden">{aviso}</p>
  {/if}
  {#snippet pie()}
    <button type="button" class="boton boton-principal" onclick={() => (abierto = false)}>
      Listo
    </button>
  {/snippet}
</Dialogo>
