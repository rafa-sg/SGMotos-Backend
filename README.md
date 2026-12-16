# SGMotos API

Backend del sistema de gestión de SGMotos: NestJS 12, Prisma 7 y PostgreSQL.
Este repositorio contiene solo la API. El frontend va aparte.

## Requisitos

- Node 24.11 o superior (versión 24)
- pnpm 12.3.4

## Uso

```bash
pnpm install
pnpm start:dev   # http://localhost:3001
pnpm test
```

## Carpetas

- `src/modules/`: un módulo por cada parte del negocio
- `src/common/`: código compartido entre módulos
- `src/prisma/`: conexión a la base de datos
- `prisma/`: esquema y migraciones
- `test/`: pruebas de la API completa
