import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss(), svelte()],
  // La app y la API comparten origen: en producción, la API sirve la app.
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  // Un AudioWorklet solo admite módulos.
  worker: { format: 'es' },
});
