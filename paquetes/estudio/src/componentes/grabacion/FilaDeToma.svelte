<script lang="ts">
  import type { Grabador, Toma } from '../../grabacion/grabador.svelte';
  import { latenciaTotal } from '../../logica/preferencias-de-grabacion';
  import { describirBeat, formatearDuracion } from '../../logica/tomas';
  import type { EstadoDeRespaldo } from '../../respaldo/texto-de-estado';
  import BotonDeIcono from '../biblioteca/BotonDeIcono.svelte';
  import EstadoDelRespaldo from '../EstadoDelRespaldo.svelte';

  interface Props {
    grabador: Grabador;
    toma: Toma;
    respaldo: EstadoDeRespaldo | undefined;
    tituloDeLetra: string;
    alBorrar: () => void;
  }

  const { grabador, toma, respaldo, tituloDeLetra, alBorrar }: Props = $props();

  const FECHA = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
  /** Segundos. Por debajo solo varía la estimación del navegador, y no se oye. */
  const NOTABLE = 0.005;

  const { datos } = $derived(toma);
  const fecha = $derived(FECHA.format(new Date(datos.grabadaEn)));
  const sonando = $derived(grabador.idSonando === toma.id);
  const parecido = $derived(grabador.parecidoDe(toma));
  const ocupado = $derived(grabador.fase !== 'reposo' && grabador.fase !== 'escuchando');
  const descargando = $derived(datos.audio === null);
  const otraLatencia = $derived(
    Math.abs(datos.latencia - latenciaTotal(grabador.preferencias)) >= NOTABLE,
  );
</script>

<li class={['flex flex-col gap-2 rounded border border-borde p-3', sonando && 'bg-seleccion']}>
  <div class="flex items-start gap-2">
    <p class="mr-auto min-w-0 text-sm">
      <span class="tabular-nums">{fecha}</span>
      <span class="font-letra tabular-nums">· {formatearDuracion(datos.duracionSegundos)}</span>
      <span class="block text-xs break-words text-tenue">{describirBeat(datos.beat)}</span>
      <EstadoDelRespaldo estado={respaldo} />
    </p>
    <BotonDeIcono etiqueta={`Borrar la toma del ${fecha}`} icono="borrar" alPulsar={alBorrar} />
  </div>

  {#if parecido === 'otrosAjustes'}
    <p class="text-sm">El beat ya no está como cuando la grabaste.</p>
    <button
      type="button"
      class="boton self-start"
      disabled={ocupado}
      onclick={() => grabador.volverAlBeatDe(toma)}
    >
      Volver al beat de la toma
    </button>
  {:else if parecido === 'otraPista'}
    <p class="text-sm">
      {#if datos.beat.pista}
        Se oirá solo tu voz. Para oírla con el beat o exportarla, carga «{datos.beat.pista.nombre}»
        en Beat.
      {:else}
        Se oirá solo tu voz. Para oírla con el beat sintetizado o exportarla, quita la pista en
        Beat.
      {/if}
    </p>
  {/if}

  <div class="flex flex-wrap gap-2">
    <button
      type="button"
      class="boton"
      aria-label={`${sonando ? 'Detener' : 'Escuchar'} la toma del ${fecha}`}
      disabled={ocupado || descargando || (parecido === 'otrosAjustes' && !sonando)}
      onclick={() => (sonando ? grabador.dejarDeEscuchar() : void grabador.escuchar(toma))}
    >
      {sonando ? 'Detener' : 'Escuchar'}
    </button>
    <button
      type="button"
      class="boton"
      aria-label={`Exportar la mezcla de la toma del ${fecha}`}
      disabled={ocupado ||
        descargando ||
        parecido === 'otraPista' ||
        grabador.idExportando !== null}
      onclick={() => void grabador.exportar(toma, tituloDeLetra)}
    >
      {grabador.idExportando === toma.id ? 'Exportando' : 'Exportar mezcla'}
    </button>
    {#if otraLatencia}
      <button
        type="button"
        class="boton"
        title={`Se grabó con ${Math.round(datos.latencia * 1000)} ms`}
        disabled={ocupado}
        onclick={() => void grabador.usarLatenciaActual(toma)}
      >
        Usar la latencia actual
      </button>
    {/if}
  </div>
</li>
