import '@fontsource-variable/spline-sans/index.css';
import '@fontsource-variable/spline-sans-mono/index.css';
import '../estilos/base.css';
import { mount } from 'svelte';
import Compartida from './Compartida.svelte';

const destino = document.querySelector('#app');
if (destino === null) throw new Error('Falta el elemento #app en compartida.html');

mount(Compartida, { target: destino });
