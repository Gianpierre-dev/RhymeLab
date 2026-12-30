<script lang="ts">
  import type { Compas, Figura } from '@rhymelab/ritmo';
  import { leerEntero } from '../../logica/entradas-del-reproductor';
  import type { Reproductor } from '../../reproductor.svelte';
  import Segmentado from '../Segmentado.svelte';
  import CampoNumerico from './CampoNumerico.svelte';

  interface Props {
    reproductor: Reproductor;
  }

  const { reproductor }: Props = $props();

  const PULSOS_MAXIMOS = 32;
  const HABITUALES: readonly Compas[] = [
    { pulsos: 4, figura: 4 },
    { pulsos: 3, figura: 4 },
    { pulsos: 6, figura: 8 },
    { pulsos: 5, figura: 4 },
    { pulsos: 7, figura: 8 },
  ];
  const FIGURAS: readonly Figura[] = [2, 4, 8, 16];
  const OTRO = 'Otro';

  const nombreDe = ({ pulsos, figura }: Compas) => `${pulsos}/${figura}`;
  const enOpcion = (texto: string) => ({ valor: texto, texto });
  const OPCIONES = [...HABITUALES.map(nombreDe), OTRO].map(enOpcion);
  const OPCIONES_DE_FIGURA = FIGURAS.map((figura) => enOpcion(`${figura}`));

  const compas = $derived(reproductor.ajustes.compas);
  let aMano = $state(false);
  const elegido = $derived(
    !aMano && HABITUALES.some((habitual) => nombreDe(habitual) === nombreDe(compas))
      ? nombreDe(compas)
      : OTRO,
  );

  function elegir(nombre: string) {
    const habitual = HABITUALES.find((candidato) => nombreDe(candidato) === nombre);
    aMano = habitual === undefined;
    if (habitual !== undefined) reproductor.ajustar({ compas: habitual });
  }

  function elegirFigura(texto: string) {
    const figura = FIGURAS.find((candidata) => `${candidata}` === texto);
    if (figura !== undefined) reproductor.ajustar({ compas: { ...compas, figura } });
  }
</script>

<Segmentado etiqueta="Compás" opciones={OPCIONES} valor={elegido} alElegir={elegir} />
{#if elegido === OTRO}
  <CampoNumerico
    etiqueta="Pulsos"
    valor={compas.pulsos}
    leer={(texto: string) => leerEntero(texto, 1, PULSOS_MAXIMOS)}
    ayuda={`De 1 a ${PULSOS_MAXIMOS}`}
    alCambiar={(pulsos: number) => reproductor.ajustar({ compas: { ...compas, pulsos } })}
  />
  <Segmentado
    etiqueta="Figura del pulso"
    opciones={OPCIONES_DE_FIGURA}
    valor={`${compas.figura}`}
    alElegir={elegirFigura}
  />
{/if}
