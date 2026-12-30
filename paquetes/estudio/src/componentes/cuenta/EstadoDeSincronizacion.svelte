<script lang="ts">
  import type { Cuenta } from '../../cuenta/cuenta.svelte';

  interface Props {
    cuenta: Cuenta;
  }

  const { cuenta }: Props = $props();

  const TEXTOS = {
    sinCuenta: 'Sin cuenta',
    sincronizando: 'Sincronizando',
    sincronizado: 'Sincronizado',
    sinConexion: 'Sin conexión',
    sinSesion: 'Sesión terminada',
    error: 'Sin sincronizar',
  } as const;

  const hayDetenidos = $derived(
    cuenta.estado.fase === 'sincronizado' && cuenta.resumen.detenidos > 0,
  );
  const falla = $derived(
    cuenta.estado.fase === 'sinSesion' || cuenta.estado.fase === 'error' || hayDetenidos,
  );
</script>

<!-- Sin región viva: cambia solo cada pocos segundos. Lo que requiere actuar se anuncia aparte. -->
<span class={['shrink-0 text-xs', falla ? 'text-aviso' : 'text-tenue']}>
  {hayDetenidos ? `${cuenta.resumen.detenidos} sin subir` : TEXTOS[cuenta.estado.fase]}
</span>
