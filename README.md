# SGMotos API

Backend del sistema de gestión de SGMotos: NestJS 12, Prisma 7 y PostgreSQL.
Este repositorio contiene solo la API. El frontend va aparte.

## Requisitos

- Node 24.11 o superior (versión 24)
- pnpm 12.3.4
- Docker Desktop encendido

## Uso

La primera vez, copia `.env.example` como `.env` y cambia la contraseña.

```bash
pnpm install
pnpm db:up       # PostgreSQL en el puerto 5434
pnpm start:dev   # http://localhost:3001
pnpm test
pnpm test:e2e    # necesita la base encendida
```

Otros comandos: `pnpm db:studio` para ver los datos y `pnpm db:down` para apagar
la base sin borrarlos. Solo Rodrigo cambia las tablas, siempre con una migración.

## Carpetas

- `src/modules/`: un módulo por cada parte del negocio
- `src/common/`: código compartido entre módulos
- `src/prisma/`: conexión a la base de datos
- `prisma/`: esquema y migraciones
- `test/`: pruebas de la API completa
