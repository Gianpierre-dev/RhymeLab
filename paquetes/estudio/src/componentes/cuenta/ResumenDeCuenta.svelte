<script lang="ts">
  import type { Cuenta } from '../../cuenta/cuenta.svelte';

  interface Props {
    cuenta: Cuenta;
  }

  const { cuenta }: Props = $props();

  const contar = (cantidad: number) => (cantidad === 1 ? '1 cambio' : `${cantidad} cambios`);

  const estado = $derived.by(() => {
    const { estado, resumen } = cuenta;
    if (estado.fase === 'error') return estado.motivo;
    if (estado.fase === 'sinConexion') return 'Sin conexión. Se sincronizará al volver.';
    if (estado.fase === 'sincronizando') return 'Sincronizando.';
    if (resumen.pendientes > resumen.detenidos) return 'Hay cambios por subir.';
    return resumen.detenidos > 0 ? 'Lo demás está sincronizado.' : 'Todo está sincronizado.';
  });

  const archivos = $derived([...(cuenta.respaldo?.values() ?? [])]);
  /** Lo que llega de otro dispositivo ya está en la cuenta. */
  const respaldados = $derived(
    archivos.filter(({ fase }) => fase === 'respaldada' || fase === 'descargando').length,
  );
</script>

<dl class="flex flex-col gap-3 text-sm">
  <div>
    <dt class="text-xs text-tenue">Estado</dt>
    <dd role="status">{estado}</dd>
  </div>
  {#if cuenta.resumen.pendientes > 0}
    <div>
      <dt class="text-xs text-tenue">Sin subir</dt>
      <dd>{contar(cuenta.resumen.pendientes)}</dd>
    </div>
  {/if}
  {#if archivos.length > 0}
    <div>
      <dt class="text-xs text-tenue">Pistas y tomas respaldadas</dt>
      <dd>{respaldados} de {archivos.length}</dd>
    </div>
  {/if}
</dl>
{#if cuenta.resumen.detenidos > 0}
  <p class="mt-3 text-sm text-aviso">
    El servidor no admitió {contar(cuenta.resumen.detenidos)}: puede que tu cuenta haya llegado a su
    máximo de letras, libretas, sesiones, estímulos, pistas o tomas, o que una letra sea demasiado
    larga. Todo sigue en este navegador.
    Borra algo que no uses y sincroniza otra vez.
  </p>
{/if}
<p class="mt-4 text-sm text-tenue">
  Se sincronizan tus libretas, letras, ajustes, sesiones de entrenamiento y estímulos.
  {#if cuenta.respaldo === null}
    Los beats y las tomas se quedan en este navegador.
  {:else}
    Los beats y las tomas se respaldan en segundo plano; cada uno indica cómo va.
  {/if}
</p>
<p class="mt-2 text-sm text-tenue">
  Si sales, lo de esta cuenta deja de verse aquí, pero se conserva en este navegador, incluido lo que
  falte subir, para cuando vuelvas a ingresar.
</p>
