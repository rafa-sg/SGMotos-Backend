# Reglas de SGMotos

Aquí están las reglas con las que se programa el sistema. Si otro documento dice algo distinto, vale este.

## Estados

- **Confirmada:** la dio Rodrigo. Solo cambia si Rodrigo lo dice.
- **Comprobada:** coincide al centavo con el sistema anterior. Falta que el cliente la confirme.
- **Provisional:** la propuso la IA para poder avanzar. Puede cambiar.
- **Sin regla:** depende de un dato que no se puede suponer. No se programa todavía.

«Hecha» indica si el sistema ya la cumple.

## Cómo se cambian

1. Si falta una regla, la IA propone la más sencilla y fácil de revertir, la anota como **Provisional** y lo avisa.
2. Si una regla provisional causa un problema, se corrige aquí y en el código, y se anota en «Cambios».
3. Si Rodrigo dice «la C4 está bien», pasa a **Confirmada**. Si dice que está mal, se corrige.
4. Una regla de dinero no cambia los contratos ya firmados: cada uno conserva sus condiciones.
5. Los cambios de tablas los aprueba Rodrigo y van en una migración.

## Generales

| N.º | Regla                                                                                                                                        | Estado      | Hecha |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----- |
| G1  | El dinero se calcula solo en el backend, con decimales exactos.                                                                              | Confirmada  | Sí    |
| G2  | Se redondea a centavos; el medio centavo sube.                                                                                               | Comprobada  | Sí    |
| G3  | Los permisos y la sucursal se validan en la API.                                                                                             | Confirmada  | Sí    |
| G4  | Cada vendedor ve solo su sucursal. El administrador ve todas.                                                                                | Confirmada  | Sí    |
| G5  | Hay cuatro roles: Administrador, Gerente, Vendedor y Cajero. Sus permisos están en la tabla de abajo.                                        | Provisional | Sí    |
| G6  | Cada gerente, vendedor o cajero pertenece a una sola sucursal y solo ve esa.                                                                 | Provisional | Sí    |
| G7  | La sesión dura 12 horas.                                                                                                                     | Provisional | Sí    |
| G8  | Las fechas usan la hora de El Salvador.                                                                                                      | Provisional | Sí    |
| G9  | La auditoría guarda quién creó, firmó, cobró o anuló.                                                                                        | Confirmada  | Sí    |
| G10 | Tras 10 intentos de login con un usuario, o 30 desde la misma conexión, en 15 minutos, se bloquea 15 minutos. Cuentan también los correctos. | Provisional | Sí    |

### Roles (G5)

| Acción                               | Administrador | Gerente | Vendedor | Cajero  |
| ------------------------------------ | ------------- | ------- | -------- | ------- |
| Sucursales que ve                    | Todas         | La suya | La suya  | La suya |
| Ver clientes y contratos             | Sí            | Sí      | Sí       | Sí      |
| Crear y editar clientes              | Sí            | Sí      | Sí       | No      |
| Cotizar y firmar contratos           | Sí            | Sí      | Sí       | No      |
| Registrar cobros                     | Sí            | Sí      | Sí       | Sí      |
| Ver reportes                         | Sí            | Sí      | Sí       | No      |
| Registrar motos y cambiar precios    | Sí            | Sí      | No       | No      |
| Eliminar cotizaciones                | Sí            | Sí      | No       | No      |
| Cambiar tasas, plazos y prima mínima | Sí            | No      | No       | No      |
| Anular contratos y pagos             | Sí            | No      | No       | No      |

## Clientes y motos

| N.º | Regla                                                            | Estado                          | Hecha |
| --- | ---------------------------------------------------------------- | ------------------------------- | ----- |
| M1  | No se repiten el DUI, el chasis ni el motor.                     | Confirmada (motor: provisional) | Sí    |
| M2  | No hay inventario de repuestos, solo una ficha por moto.         | Confirmada                      | Sí    |
| M3  | El cliente pertenece a la sucursal que lo registró.              | Provisional                     | Sí    |
| M4  | El administrador y el gerente registran motos y cambian precios. | Provisional                     | Sí    |
| M5  | Una moto vendida no se edita.                                    | Provisional                     | Sí    |
| M6  | Las motos no se trasladan entre sucursales.                      | Provisional                     | Sí    |

## Cotizaciones y planes

| N.º | Regla                                                                               | Estado      | Hecha |
| --- | ----------------------------------------------------------------------------------- | ----------- | ----- |
| C1  | El cotizador muestra juntas las cuotas de 4 a 24 meses y el plan de 3 meses.        | Confirmada  | Sí    |
| C2  | El administrador configura tasas, plazos y prima mínima.                            | Confirmada  | Sí    |
| C3  | El plan de 3 meses tiene tasa 0 y no aparece como intereses en los reportes.        | Confirmada  | Sí    |
| C4  | La tasa es 3 % mensual de 4 a 24 meses.                                             | Comprobada  | Sí    |
| C5  | El interés es fijo: tasa × monto financiado, igual en todas las cuotas.             | Comprobada  | Sí    |
| C6  | Los gastos son $35 y se restan de la prima: financiado = precio − (prima − gastos). | Comprobada  | Sí    |
| C7  | El plan de 3 meses también paga los gastos.                                         | Provisional | Sí    |
| C8  | Quien cotiza puede marcar «Sin gastos».                                             | Provisional | Sí    |
| C9  | La prima mínima es el 10 % del precio. **Es un valor inventado.**                   | Provisional | Sí    |
| C10 | El vendedor no cambia el precio de la moto al cotizar.                              | Provisional | Sí    |
| C11 | La cotización no vence. Si cambian el precio o las condiciones, se hace otra.       | Provisional | Sí    |
| C12 | El administrador y el gerente eliminan cotizaciones.                                | Provisional | Sí    |

Ejemplo de C5: $700 a 18 meses son $38.89 de capital + $21.00 de interés = $59.89 al mes.
La última cuota ajusta los centavos del redondeo.

## Contratos

| N.º | Regla                                                                                                | Estado      | Hecha |
| --- | ---------------------------------------------------------------------------------------------------- | ----------- | ----- |
| K1  | Cada contrato tiene un número único.                                                                 | Confirmada  | Sí    |
| K2  | Una moto no puede tener dos contratos activos.                                                       | Confirmada  | Sí    |
| K3  | El contrato guarda la tasa, el plazo y la prima mínima del día de la firma.                          | Confirmada  | Sí    |
| K4  | Los borradores se eliminan. Los firmados solo se anulan, con motivo, usuario y fecha.                | Confirmada  | Sí    |
| K5  | Solo el administrador anula.                                                                         | Confirmada  | Sí    |
| K6  | La cotización hace de borrador hasta que se firma.                                                   | Provisional | Sí    |
| K7  | Para firmar se exigen el nombre y el DUI.                                                            | Provisional | Sí    |
| K8  | La primera cuota vence un mes después de la firma, o en la fecha que elija el vendedor.              | Provisional | Sí    |
| K9  | Al anular, la moto vuelve a estar disponible y los pagos se conservan. No se registran devoluciones. | Provisional | Sí    |
| K10 | Un contrato pagado por completo no se anula.                                                         | Provisional | Sí    |

## Cobros

| N.º | Regla                                                                        | Estado      | Hecha |
| --- | ---------------------------------------------------------------------------- | ----------- | ----- |
| P1  | Un mismo cobro no se registra dos veces.                                     | Confirmada  | Sí    |
| P2  | Se paga primero la cuota más antigua: mora, interés y capital.               | Comprobada  | Sí    |
| P3  | La mora es el 5 % del capital pendiente de cada cuota vencida, una sola vez. | Comprobada  | Sí    |
| P4  | Hay mora desde el primer día del mes siguiente al vencimiento.               | Comprobada  | Sí    |
| P5  | Lo que se paga de más adelanta las cuotas siguientes, con su interés.        | Provisional | Sí    |
| P6  | Quien cancela antes de tiempo paga también los intereses que faltan.         | Provisional | Sí    |
| P7  | No se cobra más que la deuda.                                                | Provisional | Sí    |
| P8  | La mora no se rebaja ni se perdona.                                          | Provisional | Sí    |
| P9  | Cada pago lleva la fecha y hora reales.                                      | Provisional | Sí    |
| P10 | El gerente, el vendedor y el cajero solo cobran contratos de su sucursal.    | Provisional | Sí    |
| P11 | Solo se registra efectivo: lo recibido y el cambio.                          | Provisional | Sí    |

### Anular un pago

| N.º | Regla                                                                                                             | Estado      | Hecha |
| --- | ----------------------------------------------------------------------------------------------------------------- | ----------- | ----- |
| A1  | Se anula con motivo, usuario y fecha. El pago no se borra.                                                        | Confirmada  | Sí    |
| A2  | Solo lo hace el administrador.                                                                                    | Confirmada  | Sí    |
| A3  | Solo se anula el último pago vigente del contrato. Para corregir uno anterior, se anulan antes los más recientes. | Provisional | Sí    |
| A4  | Al anularlo, las cuotas recuperan la deuda que tenían, con su mora.                                               | Provisional | Sí    |
| A5  | Si el contrato ya estaba pagado por completo, vuelve a quedar activo.                                             | Provisional | Sí    |
| A6  | No se anulan pagos de un contrato anulado.                                                                        | Provisional | Sí    |
| A7  | No hay límite de días. La devolución del dinero se hace fuera del sistema.                                        | Provisional | Sí    |
| A8  | Si se reintenta un cobro ya anulado, se rechaza. Para cobrar otra vez se hace un cobro nuevo.                     | Provisional | Sí    |

## Reportes

| N.º | Regla                                                                                                                                               | Estado      | Hecha |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----- |
| R1  | Hay reportes de ventas, cobros y cuotas vencidas, por sucursal y fecha.                                                                             | Confirmada  | Sí    |
| R2  | El capital y el interés van separados.                                                                                                              | Confirmada  | Sí    |
| R3  | La mora va en su propia columna. Los $35 de gastos son parte del capital.                                                                           | Provisional | Sí    |
| R4  | Las ventas se cuentan por fecha de firma, sin los contratos anulados.                                                                               | Provisional | Sí    |
| R5  | Los cobros se cuentan por fecha de pago, sin los pagos anulados.                                                                                    | Provisional | Sí    |
| R6  | Los cobros de un contrato anulado sí se cuentan, porque el dinero entró.                                                                            | Provisional | Sí    |
| R7  | Una cuota está vencida desde el día siguiente a su fecha, aunque la mora empiece después. En el contrato, la que vence hoy ya cuenta como exigible. | Provisional | Sí    |
| R8  | El gerente y el vendedor ven solo los reportes de su sucursal. El cajero no ve reportes.                                                            | Provisional | Sí    |
| R9  | La prima sale en ventas, no en cobros. Los cobros solo suman pagos de cuotas.                                                                       | Provisional | Sí    |
| R10 | El interés de las ventas es el pactado; el de los cobros es el que ya se pagó.                                                                      | Provisional | Sí    |
| R11 | Las cuotas vencidas se calculan al día de hoy, no a una fecha pasada.                                                                               | Provisional | Sí    |

## Sin regla

Dependen del cliente, de Josué o de Hacienda:

- Factura electrónica: si ya se emite, con qué sistema y qué se factura.
- Si la tasa y la mora cumplen la ley, incluida la Ley contra la Usura.
- Datos reales de la empresa y de las sucursales.
- Contenido de los documentos y del ticket.
- Si se pasan los contratos del sistema anterior.

Las preguntas completas están en [`docs/por-confirmar/`](docs/por-confirmar/).

## Cambios

| Fecha      | Regla                        | Cambio y motivo                                                                                    |
| ---------- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| 2026-12-16 | Todas                        | Primera versión.                                                                                   |
| 2026-12-16 | A1 a A8                      | Se programó la anulación de pagos. Se agregó A8 para que un reintento no parezca un cobro vigente. |
| 2026-12-16 | R1 a R11                     | Se programaron los reportes. Se agregaron R9 a R11 para aclarar qué suma cada uno.                 |
| 2026-12-16 | G10                          | Se agregó el límite de intentos de login.                                                          |
| 2026-12-16 | G5, G6, M4, C8, C12, P10, R8 | Rodrigo pidió los roles Gerente y Cajero. Falta que el cliente confirme sus permisos.              |
