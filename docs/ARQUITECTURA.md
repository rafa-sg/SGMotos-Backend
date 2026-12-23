# Arquitectura de la API

Cómo está armado el backend de SGMotos y qué convenciones sigue. Las reglas del
negocio están en [`REGLAS.md`](../REGLAS.md); si este documento dice algo
distinto, vale `REGLAS.md`.

Revisado el 2026-12-21 sobre el commit `7af1166` (rama `prod`).

## Pila

- NestJS 12 con Express (`@nestjs/platform-express`), en ESM.
- Prisma 7 con el adaptador `@prisma/adapter-pg`. El cliente se genera en
  `src/generated/prisma/` (no se edita a mano).
- PostgreSQL 18 en Docker, puerto 5434, solo accesible desde la propia máquina.
- Validación con `class-validator` y `class-transformer` mediante `ValidationPipe`.
- Swagger con `@nestjs/swagger`; el plugin del CLI lee los comentarios `/** */`
  de los DTO y de los controladores.
- Límite de intentos de login con `@nestjs/throttler`.
- Pruebas con Vitest: unitarias (`*.spec.ts`, junto al código) y e2e (`test/`).
- Lint con oxlint (`--type-aware`) y formato con Prettier.

## Carpetas

```
src/
  main.ts               crea la app y escucha en PORT (3001 por defecto)
  configurar-app.ts     CORS, cookies, ValidationPipe y Swagger; lo usan main y las pruebas
  app.module.ts         módulo raíz
  seed.ts               datos inventados para desarrollo (pnpm db:seed)
  common/               código compartido sin estado de Nest
    sesion.ts           UsuarioSesion, decoradores de acceso y alcance()
    permisos.ts         lista de permisos y permisos por rol
    dinero.ts           Decimal, redondeo a centavos y paso a texto
    fechas.ts           fechas en hora de El Salvador
    validacion.ts       decoradores EsDinero, EsPorcentaje, Recortar y paginación
    anulacion.dto.ts    DTO y respuesta comunes para anular
  prisma/               PrismaService global
  modules/<parte>/      controlador, servicio, DTO y funciones puras de cada parte
  generated/prisma/     cliente generado por Prisma
prisma/
  schema.prisma         modelo de datos
  migrations/           migraciones SQL (solo Rodrigo las crea)
test/
  preparar-base.ts      crea y migra la base sgmotos_test antes del e2e
  *.e2e-spec.ts         pruebas de la API completa
```

## Capas

1. **Controlador** (`*.controller.ts`): declara la ruta, el permiso y los DTO,
   saca el usuario de la sesión con `@UsuarioActual()` y convierte la
   respuesta con una función `aX()` del DTO. No contiene reglas del negocio.
2. **Servicio** (`*.service.ts`): reglas, consultas y transacciones. Recibe
   siempre el `UsuarioSesion` para filtrar por empresa y sucursal.
3. **Funciones puras** (`calculo-credito.ts`, `aplicar-pago.ts`,
   `armar-reporte.ts`): el cálculo del dinero, sin base de datos. Sus pruebas
   `*.spec.ts` reproducen al centavo el sistema anterior.
4. **DTO** (`*.dto.ts`): clases de entrada con validación, clases de respuesta
   para Swagger y los mapeadores `aX()` que pasan `Decimal` a texto.
5. **Prisma**: `PrismaService` extiende `PrismaClient`, es global y comprueba
   la conexión con `SELECT 1` al arrancar. Si la base no responde, la API no
   arranca.

`ConfiguracionController` y `SucursalesController` usan Prisma directamente,
sin servicio, porque solo leen o guardan una fila.

## Convenciones

- **ESM.** Los imports relativos terminan en `.js`. No existe `__dirname`; se
  usa `import.meta.dirname`.
- **Dinero.** Se calcula solo en el backend con `Prisma.Decimal` y se redondea
  a centavos, con el medio centavo hacia arriba (`redondear`). Viaja en JSON
  como texto (`"1250.50"`): `EsDinero()` rechaza números para evitar float.
  Los porcentajes también son texto (`"3"` significa 3 %).
- **Fechas.** Las de calendario (`@db.Date`) se guardan como medianoche UTC y
  viajan como `AAAA-MM-DD`. «Hoy» es el día de El Salvador (`hoy()`). Los
  instantes (`creadoEn`, `anuladoEn`) son `timestamptz`.
- **Validación.** `ValidationPipe` global con `whitelist`,
  `forbidNonWhitelisted` y `transform`: un campo que no está en el DTO da 400.
  Los textos se recortan con `@Recortar()`. Las ediciones usan
  `PartialType(..., { skipNullProperties: false })`.
- **Errores.** Se lanzan excepciones de Nest con el mensaje en español:
  400 datos mal formados, 401 sin sesión, 403 sin permiso u otra sucursal,
  404 no existe o no se ve, 409 conflicto de estado o duplicado, 422 regla del
  negocio, 429 demasiados intentos de login. Formato:
  `{ message, error, statusCode }`; en 400, `message` es una lista.
  Los duplicados (`P2002` de Prisma) se traducen a 409 en cada servicio.
- **Auditoría.** Toda acción que cambia datos llama a `registrarAuditoria(tx, …)`
  dentro de la misma transacción, con acción (`motos.crear`), entidad, id,
  sucursal y un detalle opcional. No hay ruta para consultarla.
- **Concurrencia.** Las operaciones de dinero bloquean filas con
  `SELECT … FOR UPDATE`: la moto al firmar, el contrato al cobrar y al anular.
  Los planes se cambian de uno en uno con `LOCK TABLE`. Un índice parcial
  impide dos contratos `FIRMADO` para la misma moto.
- **Idempotencia.** Cada cobro lleva una `claveIdempotencia` (UUID) única.
  Reintentar con la misma clave devuelve el mismo pago; si ese pago se anuló,
  responde 409.
- **Copias de condiciones.** La cotización y el contrato copian tasa, método,
  IVA, prima mínima, mora y gastos. Cambiar un plan o la configuración no
  altera lo ya cotizado ni lo firmado; si cambió algo, firmar da 409 y hay que
  cotizar de nuevo.
- **Pruebas.** `vi.fn()`, nunca `jest.fn()`. El e2e usa la base `sgmotos_test`
  y corre los archivos de uno en uno.

## Acceso: roles, empresa y sucursal

- **Sesión.** `POST /auth/login` crea un token aleatorio, guarda su SHA-256 en
  `sesiones` y lo entrega en la cookie `sgmotos_sesion` (HttpOnly,
  SameSite=Lax, 12 horas, Secure en producción). Las contraseñas usan scrypt
  con sal. Si el usuario no existe, se compara igual con una clave falsa para
  no revelarlo por el tiempo de respuesta.
- **Guardia global.** `AccesoGuard` se registra como `APP_GUARD`. Cada método
  de controlador debe declarar uno de estos decoradores, o la ruta responde 403:
  - `@Publico()`: sin sesión (solo `POST /auth/login`).
  - `@SoloSesion()`: cualquier usuario con sesión.
  - `@Permiso('codigo')`: el rol del usuario debe tener ese permiso.

  El decorador se lee del método, no de la clase.

- **Permisos.** Los códigos están en `src/common/permisos.ts` y se guardan en
  las tablas `permisos` y `roles_permisos`. El seed los asigna así:

  | Rol           | Sucursales | Permisos                                                    |
  | ------------- | ---------- | ----------------------------------------------------------- |
  | Administrador | Todas      | Todos                                                       |
  | Vendedor      | La suya    | `PERMISOS_VENDEDOR`: ver, cotizar, firmar, cobrar, reportes |

  El seed convierte en vendedores a los usuarios de los roles Gerente y
  Cajero, que existieron hasta el 2026-12-21, y borra esos roles.

- **Empresa y sucursal.** `alcance(usuario)` devuelve `{ empresaId }` para
  quien ve todas las sucursales y `{ empresaId, sucursalId }` para los demás.
  Toda consulta de datos del negocio lo incluye en su `where`, así que un
  registro de otra sucursal da 404, no 403. Al crear, `sucursalParaCrear()`
  usa la sucursal propia o exige `sucursalId` al administrador. En la base,
  las tablas apuntan al par `(sucursal_id, empresa_id)` de `sucursales`, de
  modo que un registro no puede tener una sucursal de otra empresa.

## Flujo de una petición

Ejemplo: `POST /contratos/7/pagos` de un vendedor.

1. Express aplica CORS (solo `CORS_ORIGIN`, con credenciales) y `cookieParser`.
2. `AccesoGuard` lee la cookie, busca la sesión vigente y el usuario activo con
   su rol y permisos, y comprueba `pagos.registrar`. Deja el usuario en
   `request.usuario`.
3. `ValidationPipe` convierte el cuerpo en `RegistrarPagoDto` y lo valida.
4. `PagosController.registrar` llama a `PagosService.registrar`.
5. El servicio abre una transacción, bloquea el contrato, lo busca con
   `alcance(usuario)`, revisa la clave de idempotencia y reparte el monto con
   `aplicarPago()` (mora, interés y capital, desde la cuota más antigua).
6. Actualiza las cuotas, crea el pago con su detalle por cuota, marca el
   contrato `FINALIZADO` si ya no queda capital y registra la auditoría.
7. El controlador responde con `aPago()`: todo el dinero como texto.

## Modelo de datos

Todas las tablas del negocio llevan `empresa_id`; las operativas llevan además
`sucursal_id` (regla G11). Los nombres en la base van en snake_case
(`@map`).

| Tabla                                 | Qué guarda                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| `empresas`                            | Empresa. Hoy solo «SGMotos».                                                                  |
| `configuracion`                       | Por empresa: método de interés (FIJO o SALDO), IVA y cuotas para avisar.                      |
| `topes_legales`                       | Tope legal de interés anual con su fecha de inicio. Vacía y sin uso.                          |
| `sucursales`                          | Sucursales de cada empresa, con contacto, mapa y foto para la página pública.                 |
| `roles`, `permisos`, `roles_permisos` | Roles, códigos de permiso y su relación.                                                      |
| `usuarios`                            | Usuarios con su rol, empresa y sucursal (vacía para el administrador).                        |
| `sesiones`                            | Hash del token y vencimiento.                                                                 |
| `perfiles`                            | Perfil de riesgo del cliente con su tasa. Sin uso en la API.                                  |
| `clientes`                            | Datos del cliente; DUI opcional al cotizar y obligatorio al firmar.                           |
| `modelos`                             | Marca y modelo, únicos sin distinguir mayúsculas; prima mínima propia (sin uso).              |
| `motos`                               | Ficha de cada moto: chasis, motor, año, precio y estado.                                      |
| `planes`                              | Plazos, tasa, prima mínima, mora y gastos; fechas de promoción (sin uso).                     |
| `cotizaciones`                        | Cálculo guardado con copia de las condiciones. Hace de borrador.                              |
| `contratos`                           | Contrato firmado con copia de las condiciones, anulación y recogida.                          |
| `cuotas`                              | Plan de pagos: capital, interés y lo pagado de capital, interés y mora.                       |
| `pagos`                               | Cobros con desglose, efectivo recibido, cambio y anulación.                                   |
| `pagos_cuotas`                        | Cuánto de cada pago fue a cada cuota.                                                         |
| `auditoria`                           | Quién hizo qué, sobre qué registro y cuándo.                                                  |
| `modelos` (web)                       | Además: clave, categoría, cc, precio web y anterior, datos técnicos (JSON con orden) y fotos. |
| `articulos`                           | Electrodomésticos y muebles del almacén, con stock por sucursal.                              |
| `cierres_caja`                        | Totales de cada mes cerrado, por sucursal. Uno por mes.                                       |
| `facturas`                            | DTE en borrador de una venta o un cobro. Sin conexión con Hacienda.                           |

Estados:

- Moto: `DISPONIBLE` → `VENDIDA` al firmar; vuelve a `DISPONIBLE` al anular el
  contrato. `RECOGIDA` existe, pero nada la asigna todavía.
- Contrato: `FIRMADO` → `FINALIZADO` al pagar todo (vuelve a `FIRMADO` si se
  anula el último pago) o `ANULADO`. `BORRADOR` y `MOTO_RECOGIDA` existen,
  pero nada los asigna.

Las migraciones agregan lo que Prisma no expresa: índices parciales y sin
mayúsculas, y `CHECK` sobre montos, porcentajes, saldos y anulaciones.

## Rutas

Swagger en `/docs` y el esquema en `/docs-json` (no se publican con
`NODE_ENV=production`).

| Módulo        | Ruta                                                                         | Acceso                  |
| ------------- | ---------------------------------------------------------------------------- | ----------------------- |
| auth          | `POST /auth/login`                                                           | Pública                 |
|               | `POST /auth/logout`, `GET /auth/yo`                                          | Sesión                  |
| sucursales    | `GET /sucursales`                                                            | Sesión                  |
|               | `GET /sucursales/publicas`                                                   | Pública                 |
|               | `POST`, `PATCH /:id`, `DELETE /:id`, `POST /:id/foto`                        | `sucursales.editar`     |
| usuarios      | `GET /roles`, `GET /usuarios`, `GET /usuarios/:id`                           | `usuarios.administrar`  |
|               | `POST /usuarios`, `PATCH /usuarios/:id`                                      | `usuarios.administrar`  |
| planes        | `GET /planes`                                                                | `planes.ver`            |
|               | `POST /planes`, `PATCH /planes/:id`                                          | `planes.editar`         |
| configuracion | `GET /configuracion`                                                         | `planes.ver`            |
|               | `PATCH /configuracion`                                                       | `planes.editar`         |
| motos         | `GET /motos`, `GET /motos/:id`                                               | `motos.ver`             |
|               | `POST /motos`, `PATCH /motos/:id`, `DELETE /motos/:id`                       | `motos.editar`          |
| clientes      | `GET /clientes`, `GET /clientes/:id`                                         | `clientes.ver`          |
|               | `POST /clientes`                                                             | `clientes.crear`        |
|               | `PATCH /clientes/:id`                                                        | `clientes.editar`       |
| cotizaciones  | `POST /cotizaciones/calcular`, `POST /cotizaciones`                          | `cotizaciones.crear`    |
|               | `GET /cotizaciones`, `GET /cotizaciones/:id`                                 | `cotizaciones.ver`      |
|               | `DELETE /cotizaciones/:id`                                                   | `cotizaciones.eliminar` |
|               | `POST /cotizaciones/:id/firmar`                                              | `contratos.firmar`      |
| contratos     | `GET /contratos`, `GET /contratos/:id`                                       | `contratos.ver`         |
|               | `POST /contratos/:id/anular`                                                 | `contratos.anular`      |
| pagos         | `POST /contratos/:id/pagos/calcular`, `POST /contratos/:id/pagos`            | `pagos.registrar`       |
|               | `GET /contratos/:id/pagos`, `GET /pagos/:id`                                 | `pagos.ver`             |
|               | `POST /pagos/:id/anular`                                                     | `pagos.anular`          |
| reportes      | `GET /reportes/ventas`, `/cobros`, `/cuotas-vencidas`                        | `reportes.ver`          |
| articulos     | `GET /articulos`, `GET /articulos/categorias`, `GET /articulos/:id`          | `articulos.ver`         |
|               | `POST`, `PATCH /:id`, `POST /:id/stock`, `DELETE /:id`                       | `articulos.editar`      |
| catalogo      | `GET /modelos`, `GET /modelos/:id`                                           | `motos.ver`             |
|               | `PATCH /modelos/:id`, `POST /modelos/:id/fotos`, `DELETE /modelos/:id/fotos` | `motos.editar`          |
|               | `GET /catalogo/motos`, `GET /catalogo/articulos`                             | Pública                 |
|               | `GET /reportes/cuotas-por-vencer`                                            | `reportes.ver`          |
| caja          | `GET /caja/cierres`                                                          | `reportes.ver`          |
|               | `POST /caja/cierres`                                                         | `caja.cerrar`           |
| facturas      | `GET /facturas`, `GET /facturas/:id`                                         | `facturas.ver`          |
|               | `POST /facturas`, `POST /facturas/:id/emitir` (501)                          | `facturas.crear`        |

Las fotos se guardan en `ARCHIVOS_DIR` (por defecto `./archivos`, fuera de
git) y se sirven sin sesión en `/archivos/...`.

Las listas aceptan `buscar`, `pagina` y `porPagina` (máximo 100) y responden
`{ datos, total }`. Los reportes reciben `desde`, `hasta` (como máximo un año)
y `sucursalId`, y devuelven `total`, `porSucursal` y `detalle`.

## Qué falta

Reglas confirmadas que ya tienen tablas pero que la API no aplica:

- Perfil de riesgo y tasa propia del cliente (C4, C15).
- Prima mínima por modelo (C9); hoy se usa la del plan, 10 % inventado.
- Fechas de inicio y fin de la promoción de 3 meses (C3).
- Tope legal de interés (C14, C16); su valor está en «Sin regla».
- Aviso de moto recogible y registro de la recogida (K11, K12).
- Cobrar en cualquier sucursal (P10, G4).
- Abono extra a capital (P5); falta la respuesta del cliente.

Módulos sin código: `cuotas`. Facturas es solo un esqueleto: crea borradores
con los montos cobrados, sin desglose de IVA, firma ni envío a Hacienda (la
factura electrónica no tiene regla). No hay rutas para perfiles, modelos,
topes ni auditoría.

El sitio público del front (catálogo, electrodomésticos, cuentas de clientes y
solicitudes de cotización) no tiene contraparte en la API ni reglas del
cliente: la API es solo para el personal.

## Deuda técnica

- No hay un filtro global para errores de Prisma: un `P2002` no previsto, o un
  `P2025` o `P2003`, responde 500.
- DUI, chasis, motor, nombre de usuario y número de contrato son únicos en
  toda la base, no por empresa. Con una segunda empresa chocarían.
- El número de contrato es un contador global, sin serie por empresa ni
  sucursal.
- El pago guarda la sucursal del contrato, no la de quien cobra; habrá que
  cambiarlo con P10.
- El reporte de ventas cuenta solo `FIRMADO` y `FINALIZADO`. Al programar la
  recogida habrá que decidir si `MOTO_RECOGIDA` cuenta como venta.
- El límite de login vive en memoria: se reinicia con la API y no se comparte
  entre varias instancias.
- Las sesiones vencidas solo se borran cuando ese mismo usuario vuelve a
  iniciar sesión; no hay limpieza periódica.
- `fechaPrimeraCuota` al firmar no tiene fecha máxima.
- `configurar-app.ts` usa `http://localhost:3000` si falta `CORS_ORIGIN`.
- `pdfmake` y `pg-boss` están instalados y no se usan.
- Lint: 0 errores; avisos de `no-misused-spread` al copiar DTO y de `sort()`
  sin comparador en el e2e.
- Las fotos viven en el disco de la API: con varias instancias o un servidor
  nuevo hay que copiarlas, y van en las copias de seguridad.
- El e2e muestra un aviso de `pg` por consultas simultáneas en un mismo
  cliente; no falla, pero `pg@9` lo convertirá en error.
- Swagger no documenta las respuestas de error.

## Entorno local

- `PORT` vale 3001 por defecto. En este equipo, Cursor reenvía los puertos
  3000 y 3001 en `localhost` y responde vacío: si la API no contesta, revisa
  la pestaña «Ports» de Cursor o usa otro puerto en tu `.env`.
- `CORS_ORIGIN` debe ser la dirección del front; con Vite es
  `http://localhost:5173`. Con cookies, en producción la web y la API deben
  compartir dominio principal y usar HTTPS.
