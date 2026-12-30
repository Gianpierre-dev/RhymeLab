import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/bd/esquema/index.ts',
  out: './migraciones',
});
