# SGMotos API

Backend del sistema de gestión de SGMotos: NestJS 12, Prisma 7 y PostgreSQL.
Este repositorio contiene solo la API. El frontend va aparte.

## Requisitos

- Node 24.11 o superior (versión 24)
- pnpm 12.3.4
- Docker Desktop encendido

## Uso

La primera vez, copia `.env.example` como `.env` y cambia las contraseñas.

```bash
pnpm install
pnpm db:up       # PostgreSQL en el puerto 5434
pnpm db:migrate  # crea las tablas
pnpm db:seed     # datos inventados: admin y vendedor1 a 3
pnpm start:dev   # Swagger en http://localhost:3001/docs
pnpm test
pnpm test:e2e    # necesita la base encendida
```

Los usuarios inventados usan la contraseña `SEED_CLAVE` de tu `.env`. Las pruebas
usan otra base, `sgmotos_test`, y no tocan tus datos.

Para probar la factura electrónica, `pnpm dte:pruebas` levanta un simulador de
Hacienda y otra copia de la API en http://localhost:3101/docs, con su propia base
y datos inventados. `pnpm dte:minimas` corre las pruebas que exige Hacienda para
autorizar la emisión; sin opciones, también usa el simulador.

Otros comandos: `pnpm db:studio` para ver los datos y `pnpm db:down` para apagar
la base sin borrarlos. Solo Rodrigo cambia las tablas, siempre con una migración.

## Carpetas

- `src/modules/`: un módulo por cada parte del negocio
- `src/common/`: código compartido entre módulos
- `src/prisma/`: conexión a la base de datos
- `prisma/`: esquema y migraciones
- `test/`: pruebas de la API completa

## Arquitectura

[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) explica cómo está armada la API:
capas, convenciones, flujo de una petición, modelo de datos, rutas y lo que falta.

## Reglas

[`REGLAS.md`](REGLAS.md) reúne las reglas del negocio e indica cuáles son provisionales.

## Por confirmar

En [`docs/por-confirmar/`](docs/por-confirmar/) están las preguntas para el
cliente y lo que debe verificar el equipo, con un documento por fase.
