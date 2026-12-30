# Un solo servicio: la API sirve también la aplicación compilada.
FROM node:24-slim

ENV CI=true
RUN corepack enable
WORKDIR /app

# Primero solo los manifiestos: la instalación se reutiliza mientras no cambien.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY paquetes/api/package.json paquetes/api/
COPY paquetes/contratos/package.json paquetes/contratos/
COPY paquetes/datos/package.json paquetes/datos/
COPY paquetes/estudio/package.json paquetes/estudio/
COPY paquetes/motor/package.json paquetes/motor/
COPY paquetes/ritmo/package.json paquetes/ritmo/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @rhymelab/estudio build
RUN pnpm exec bun paquetes/api/herramientas/comprimir-app.ts paquetes/estudio/dist

ENV ENTORNO=produccion
ENV ANFITRION=0.0.0.0
ENV DIRECTORIO_APP=/app/paquetes/estudio/dist

USER node
WORKDIR /app/paquetes/api
# Bun es una dependencia del workspace: la versión la fija el archivo de bloqueo.
ENV PATH=/app/node_modules/.bin:$PATH
# Las migraciones se aplican antes de atender: si fallan, el contenedor no arranca y
# sigue en servicio la versión anterior.
CMD ["sh", "-c", "bun --no-env-file src/migrar.ts && exec bun --no-env-file src/servidor.ts"]
