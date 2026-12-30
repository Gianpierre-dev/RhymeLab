import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['paquetes/*/pruebas/**/*.test.ts'],
    // Los tests de la API crean una base en memoria con todas las migraciones: con la máquina
    // cargada superan los valores por defecto (5 s por test y 10 s por preparación).
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
