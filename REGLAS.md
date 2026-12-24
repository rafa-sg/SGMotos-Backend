# Reglas de SGMotos

Aquí están las reglas con las que se programa el sistema. Si otro documento dice algo distinto, vale este.

## Estados

- **Confirmada:** la dio Rodrigo. Solo cambia si Rodrigo lo dice.
- **Comprobada:** coincide al centavo con el sistema anterior. Falta que el cliente la confirme.
- **Provisional:** la propuso la IA para poder avanzar. Puede cambiar.
- **Sin regla:** depende de un dato que no se puede suponer. No se programa todavía.

«Hecha» indica si el sistema ya la cumple. «Tablas» significa que la base ya puede guardarla, pero la API todavía no la aplica.

## Cómo se cambian

1. Si falta una regla, la IA propone la más sencilla y fácil de revertir, la anota como **Provisional** y lo avisa.
2. Si una regla provisional causa un problema, se corrige aquí y en el código, y se anota en «Cambios».
3. Si Rodrigo dice «la C4 está bien», pasa a **Confirmada**. Si dice que está mal, se corrige.
4. Una regla de dinero no cambia los contratos ya firmados: cada uno conserva sus condiciones.
5. Los cambios de tablas los aprueba Rodrigo y van en una migración.

## Generales

| N.º | Regla                                                                                                                                        | Estado      | Hecha        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------ |
| G1  | El dinero se calcula solo en el backend, con decimales exactos.                                                                              | Confirmada  | Sí           |
| G2  | Se redondea a centavos; el medio centavo sube.                                                                                               | Comprobada  | Sí           |
| G3  | Los permisos y la sucursal se validan en la API.                                                                                             | Confirmada  | Sí           |
| G4  | Cada vendedor ve solo su sucursal, salvo para cobrar. El administrador ve todas.                                                             | Confirmada  | Falta cobrar |
| G5  | Hay dos roles: Administrador y Vendedor. Sus permisos están en la tabla de abajo.                                                            | Provisional | Sí           |
| G6  | Cada vendedor pertenece a una sola sucursal y solo ve esa. El administrador no tiene sucursal.                                               | Provisional | Sí           |
| G7  | La sesión dura 12 horas.                                                                                                                     | Provisional | Sí           |
| G8  | Las fechas usan la hora de El Salvador.                                                                                                      | Provisional | Sí           |
| G9  | La auditoría guarda quién creó, firmó, cobró o anuló.                                                                                        | Confirmada  | Sí           |
| G10 | Tras 10 intentos de login con un usuario, o 30 desde la misma conexión, en 15 minutos, se bloquea 15 minutos. Cuentan también los correctos. | Provisional | Sí           |
| G11 | Los datos del negocio llevan empresa y sucursal. Los planes, perfiles y modelos llevan solo empresa.                                         | Confirmada  | Sí           |

### Roles (G5)

| Acción                                 | Administrador | Vendedor |
| -------------------------------------- | ------------- | -------- |
| Sucursales que ve                      | Todas         | La suya  |
| Ver clientes y contratos               | Sí            | Sí       |
| Crear y editar clientes                | Sí            | Sí       |
| Cotizar y firmar contratos             | Sí            | Sí       |
| Registrar cobros                       | Sí            | Sí       |
| Ver reportes y cierres de caja         | Sí            | Sí       |
| Registrar, editar y borrar motos       | Sí            | No       |
| Ver artículos del almacén              | Sí            | Sí       |
| Registrar artículos y cambiar su stock | Sí            | No       |
| Eliminar cotizaciones                  | Sí            | No       |
| Cambiar tasas, plazos y prima mínima   | Sí            | No       |
| Anular contratos y pagos               | Sí            | No       |
| Administrar usuarios y sucursales      | Sí            | No       |
| Cerrar la caja del mes                 | Sí            | No       |
| Ver y crear facturas (borrador)        | Sí            | No       |
| Leer los códigos de Hacienda           | Sí            | Sí       |

### Usuarios y sucursales

| N.º | Regla                                                                                                      | Estado      | Hecha |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------- | ----- |
| U1  | El nombre de usuario va en minúsculas, de 3 a 50 letras, números, punto, guion o guion bajo. No se repite. | Provisional | Sí    |
| U2  | La contraseña tiene al menos 8 caracteres. Al cambiarla o desactivar al usuario, se cierran sus sesiones.  | Provisional | Sí    |
| U3  | Los usuarios no se borran, se desactivan. Nadie se desactiva ni cambia su propio rol.                      | Provisional | Sí    |
| U4  | Una sucursal solo se borra si nunca se usó. Si tiene datos, se oculta de la web o se desactiva.            | Provisional | Sí    |
| U5  | La página pública muestra las sucursales activas y visibles. La foto es JPG, PNG o WebP de hasta 5 MB.     | Provisional | Sí    |

### Almacén

| N.º | Regla                                                                                                              | Estado      | Hecha |
| --- | ------------------------------------------------------------------------------------------------------------------ | ----------- | ----- |
| L1  | Los electrodomésticos, muebles y celulares se cuentan por cantidad en cada sucursal, no por serie.                 | Provisional | Sí    |
| L2  | Un artículo no se repite en una sucursal con el mismo nombre y marca. El precio puede quedar vacío.                | Provisional | Sí    |
| L3  | El stock no queda negativo. Cada cambio queda en la auditoría. Se venden de contado (F9); todavía no se financian. | Provisional | Sí    |

### Página web y cobros

| N.º | Regla                                                                                                                                                                                                      | Estado      | Hecha |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----- |
| W1  | La web muestra los modelos visibles que tienen clave, con el precio publicado o «Consultar precio».                                                                                                        | Provisional | Sí    |
| W2  | Las existencias de la web cuentan solo unidades disponibles y stock de sucursales activas y visibles. Sin existencias, la moto sale «por encargo».                                                         | Provisional | Sí    |
| W3  | Un artículo se muestra una vez por categoría, nombre y marca, con el menor precio entre sucursales.                                                                                                        | Provisional | Sí    |
| W4  | La web muestra todas las marcas de motos registradas, con su logo si lo tienen.                                                                                                                            | Provisional | Sí    |
| E1  | Un cliente está en mora si tiene una cuota vencida sin pagar (desde el día siguiente), aunque la mora se cobre desde el mes siguiente. Por vencer: ninguna vencida y una que vence en los próximos 7 días. | Provisional | Sí    |

### Cierre de caja

| N.º | Regla                                                                                                                         | Estado      | Hecha |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ----------- | ----- |
| J1  | La caja se cierra por sucursal y mes, una sola vez, y solo cuando el mes ya terminó (hora de El Salvador).                    | Provisional | Sí    |
| J2  | El cierre guarda los totales de ese momento: primas y gastos de las ventas (R4) y capital, interés y mora de los cobros (R5). | Provisional | Sí    |
| J3  | No se anula un pago de un mes cerrado.                                                                                        | Provisional | Sí    |

## Clientes y motos

| N.º | Regla                                                                                                                                                                                                                                                                                                                               | Estado                          | Hecha |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ----- |
| M1  | No se repiten el DUI, el chasis ni el motor.                                                                                                                                                                                                                                                                                        | Confirmada (motor: provisional) | Sí    |
| M2  | No hay inventario de repuestos, solo una ficha por moto.                                                                                                                                                                                                                                                                            | Confirmada                      | Sí    |
| M3  | El cliente pertenece a la sucursal que lo registró.                                                                                                                                                                                                                                                                                 | Provisional                     | Sí    |
| M4  | Solo el administrador registra motos y cambia precios.                                                                                                                                                                                                                                                                              | Provisional                     | Sí    |
| M5  | Una moto vendida no se edita. Si no tiene color se le puede agregar, porque la factura lo exige (F9); quien firma el contrato también puede agregarlo.                                                                                                                                                                              | Provisional                     | Sí    |
| M6  | Las motos no se trasladan entre sucursales.                                                                                                                                                                                                                                                                                         | Provisional                     | Sí    |
| M7  | Los modelos se guardan aparte. Al registrar una moto se usa el que ya existe, sin distinguir mayúsculas, o se crea.                                                                                                                                                                                                                 | Provisional                     | Sí    |
| M8  | Una moto solo se borra si está disponible y nunca se cotizó. Si tiene historia, se conserva.                                                                                                                                                                                                                                        | Provisional                     | Sí    |
| M9  | Las marcas de motos se registran aparte, con nombre y logo, y no se repiten. Al registrar una moto con una marca nueva, la marca se registra sola. Cambiar su nombre lo cambia en sus modelos. No se borra si tiene motos o modelos con ficha para la web; sus modelos vacíos se borran con ella. Solo las cambia el administrador. | Provisional                     | Sí    |

## Cotizaciones y planes

| N.º | Regla                                                                                                                                                                                                                                      | Estado                         | Hecha             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | ----------------- |
| C1  | El cotizador muestra juntas las cuotas de 4 a 24 meses y el plan de 3 meses.                                                                                                                                                               | Confirmada                     | Sí                |
| C2  | El administrador configura tasas, plazos y prima mínima. La tasa del plan es la que se propone; se puede negociar (C17).                                                                                                                   | Confirmada                     | Sí                |
| C3  | El plan de 3 meses es una promoción para todas las motos, con fecha de inicio y fin y tasa 0. No aparece como intereses. Un contrato firmado la conserva.                                                                                  | Confirmada                     | Faltan las fechas |
| C4  | Hay dos perfiles de cliente: buen historial, 3 % mensual, y más riesgo, 4 %. Las tasas se editan y un cliente puede tener una propia. El administrador asigna el perfil y anota el motivo. En una cotización se puede negociar otra (C17). | Confirmada                     | Tablas            |
| C5  | El método de interés es configurable: SALDO (cuota nivelada) o FIJO (sobre lo financiado). Se usa FIJO, como en los tres contratos reales revisados.                                                                                       | Confirmada                     | Sí                |
| C6  | Los gastos son $35, salvo que se negocien (C17), y se restan de la prima: financiado = precio − (prima − gastos). No se cobran trámites, seguro ni comisión.                                                                               | Confirmada                     | Sí                |
| C7  | El plan de 3 meses también paga los gastos.                                                                                                                                                                                                | Provisional                    | Sí                |
| C8  | Quien cotiza puede marcar «Sin gastos».                                                                                                                                                                                                    | Provisional                    | Sí                |
| C9  | La prima mínima depende del modelo y puede ser un porcentaje o un monto. Si el modelo no la tiene, se usa la del plan: 10 %, **un valor inventado.**                                                                                       | Confirmada (10 %: provisional) | Tablas            |
| C10 | El vendedor no cambia el precio de la moto al cotizar.                                                                                                                                                                                     | Provisional                    | Sí                |
| C11 | La cotización no vence. Si cambian el precio o las condiciones, se hace otra.                                                                                                                                                              | Provisional                    | Sí                |
| C12 | Solo el administrador elimina cotizaciones.                                                                                                                                                                                                | Provisional                    | Sí                |
| C13 | Al interés y a la mora se les suma el IVA del 13 %, configurable.                                                                                                                                                                          | Confirmada                     | Sí                |
| C14 | El tope legal de interés se guarda con su fecha de inicio. El cotizador bloquea lo que lo pase y solo afecta a contratos nuevos.                                                                                                           | Confirmada                     | Tablas            |
| C15 | Un cliente sin perfil paga la tasa del plan. El plan con tasa 0 no usa el perfil.                                                                                                                                                          | Provisional                    | Tablas            |
| C16 | El tope legal se guarda como tasa anual.                                                                                                                                                                                                   | Provisional                    | Tablas            |
| C17 | El vendedor y el administrador pueden negociar la tasa y los gastos de una cotización, y el contrato los conserva. La promoción de tasa 0 no cambia de tasa.                                                                               | Confirmada                     | Sí                |
| C18 | La tasa y los gastos negociados no tienen mínimo ni máximo del negocio. Tampoco se bloquea el tope legal mientras no se programe C14.                                                                                                      | Provisional                    | Sí                |

El administrador cambia el método y el IVA en `PATCH /configuracion`. El interés y la mora que devuelve la API ya incluyen el IVA.

Ejemplos con IVA, FIJO y 3 % mensual, de contratos reales:

| Financiado | Meses | Capital | Interés | Cuota   |
| ---------- | ----- | ------- | ------- | ------- |
| $1,354.00  | 12    | $112.83 | $45.90  | $158.73 |
| $1,634.00  | 30    | $54.47  | $55.39  | $109.86 |
| $874.00    | 12    | $72.83  | $29.63  | $102.46 |

La última cuota ajusta los centavos del redondeo.

## Contratos

| N.º | Regla                                                                                                                                                                               | Estado      | Hecha  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ |
| K1  | Cada contrato tiene un número único.                                                                                                                                                | Confirmada  | Sí     |
| K2  | Una moto no puede tener dos contratos activos.                                                                                                                                      | Confirmada  | Sí     |
| K3  | El contrato guarda la tasa, el plazo, la prima mínima, el método de interés y el IVA del día de la firma.                                                                           | Confirmada  | Sí     |
| K4  | Los borradores se eliminan. Los firmados solo se anulan, con motivo, usuario y fecha.                                                                                               | Confirmada  | Sí     |
| K5  | Solo el administrador anula.                                                                                                                                                        | Confirmada  | Sí     |
| K6  | La cotización hace de borrador hasta que se firma.                                                                                                                                  | Provisional | Sí     |
| K7  | Para firmar se exigen el nombre y el DUI.                                                                                                                                           | Provisional | Sí     |
| K8  | La primera cuota vence un mes después de la firma, o en la fecha que elija el vendedor.                                                                                             | Provisional | Sí     |
| K9  | Al anular, la moto vuelve a estar disponible y los pagos se conservan. No se registran devoluciones.                                                                                | Provisional | Sí     |
| K10 | Un contrato pagado por completo no se anula.                                                                                                                                        | Provisional | Sí     |
| K11 | Con 2 cuotas vencidas, un número configurable, el sistema avisa que la moto se puede recoger. Una persona decide. El contrato pasa a MOTO RECOGIDA y conserva su saldo e historial. | Confirmada  | Tablas |
| K12 | Al recoger una moto se guardan el motivo, el usuario y la fecha. La moto queda como RECOGIDA y no se puede vender.                                                                  | Provisional | Tablas |

## Cobros

| N.º | Regla                                                                                                                                                  | Estado      | Hecha |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ----- |
| P1  | Un mismo cobro no se registra dos veces.                                                                                                               | Confirmada  | Sí    |
| P2  | Se paga primero la cuota más antigua: mora, interés y capital.                                                                                         | Comprobada  | Sí    |
| P3  | La mora es el 5 % del capital pendiente de cada cuota vencida, más IVA, una sola vez.                                                                  | Confirmada  | Sí    |
| P4  | Hay mora desde el primer día del mes siguiente al vencimiento. **En duda:** el sistema anterior la cobró en el mismo mes en 6 pagos tardíos y en 2 no. | Provisional | Sí    |
| P5  | Lo que sobra de un pago abona a capital. En los contratos reales se descuenta de la última cuota.                                                      | Confirmada  | No    |
| P6  | Quien cancela antes de tiempo paga también los intereses que faltan.                                                                                   | Provisional | Sí    |
| P7  | No se cobra más que la deuda.                                                                                                                          | Provisional | Sí    |
| P8  | La mora no se rebaja ni se perdona.                                                                                                                    | Provisional | Sí    |
| P9  | Cada pago lleva la fecha y hora reales.                                                                                                                | Provisional | Sí    |
| P10 | Una cuota se puede cobrar en cualquier sucursal.                                                                                                       | Confirmada  | No    |
| P11 | Solo se registra efectivo: lo recibido y el cambio.                                                                                                    | Provisional | Sí    |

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
| R8  | El vendedor ve solo los reportes de su sucursal.                                                                                                    | Provisional | Sí    |
| R9  | La prima sale en ventas, no en cobros. Los cobros solo suman pagos de cuotas.                                                                       | Provisional | Sí    |
| R10 | El interés de las ventas es el pactado; el de los cobros es el que ya se pagó.                                                                      | Provisional | Sí    |
| R11 | Las cuotas vencidas se calculan al día de hoy, no a una fecha pasada.                                                                               | Provisional | Sí    |

## Factura electrónica

Se emiten la Factura (01) y el crédito fiscal (03), de contado y a crédito, y las notas de remisión (04), crédito (05) y débito (06). Solo se ha probado con un simulador local, no con Hacienda. Fuente: Normativa DTE 2.0 y schemas en `docs/hacienda/`. Todas son **Provisionales** hasta que Rodrigo las confirme.

- **F1.** Todo va al ambiente de pruebas. Producción exige dos variables: `DTE_AMBIENTE=01` y `DTE_PERMITIR_PRODUCCION=SI`.
- **F2.** Una venta o un interés tiene un solo documento vigente. Repetir la petición no crea otro.
- **F3.** Un documento sellado no se edita ni se borra. Solo se puede invalidar.
- **F4.** El número de control es corrido por sucursal: lo comparten sus cajas y sus tipos de documento, y vuelve a 1 cada año (Normativa 7.1.2). Separarlo por caja o por tipo requiere una resolución de Hacienda.
- **F5.** Las notas de crédito y débito ajustan créditos fiscales, no Facturas.
- **F6.** Con prima y saldo a crédito, la condición de la operación es 3 (otro).
- **F7.** La venta de contado y su Factura se guardan juntas o no se guarda ninguna. El envío a Hacienda va después, en segundo plano.
- **F8.** Sin los datos fiscales completos, incluida la razón social, o sin decidir si los precios incluyen IVA, no se vende.
- **F9.** Para facturar, una moto necesita color, y un electrodoméstico marca, modelo, precio y número de serie. La serie se escribe al vender y no se repite en el mismo artículo.
- **F10.** Los pagos de una venta de contado suman el total exacto. El precio sale del inventario; solo se puede bajar con descuento.
- **F11.** Se envía hasta 3 veces seguidas y siempre se consulta antes de reenviar (Manual Tecnológico 3.3). Después se sigue cada 15 minutos (F29).
- **F12.** Un documento rechazado se corrige con el mismo código, número y fecha. Hacienda da 24 horas.
- **F13.** Desde $25,000 la Factura lleva nombre, tipo y número de documento del cliente. Por menos, no se piden (Manual del Sistema de Facturación 2.1, sección 2.2).
- **F14.** Solo el Administrador factura, con el permiso que ya tenía.
- **F15.** El crédito fiscal exige NIT, NRC, actividad económica, dirección completa y correo del cliente. Cobra lo mismo que la Factura, con el IVA separado.
- **F16.** Una nota de crédito o débito ajusta líneas de un crédito fiscal sellado, hasta 3 meses después de su fecha. El monto se escribe con IVA.
- **F17.** Las notas de crédito de un mismo crédito fiscal no suman más que su total. No devuelven dinero ni el producto al inventario: eso se registra aparte.
- **F18.** La nota de remisión acompaña una venta ya documentada (una sola vez) o productos disponibles, hacia un cliente o hacia otra sucursal. No mueve el inventario ni cambia la sucursal de la moto.
- **F19.** El IVA retenido y percibido del 1 % va en 0.
- **F20.** La tasa de interés es interés más IVA, y la mora del 5 % también lleva IVA. Confirma C13 y P3; se aplica al facturar intereses.
- **F21.** Los precios del inventario ya incluyen IVA.
- **F22.** El IVA del interés se declara cuando se cobra la cuota, no cuando vence.
- **F23.** Los $35 de gastos llevan IVA.
- **F24.** Invalidar exige un permiso aparte, `facturas.invalidar`, que solo tiene el Administrador. Queda quién lo hizo en el sistema, quién lo realiza y quién lo pide, con su documento.
- **F25.** Por error u otro motivo (tipos 1 y 3), primero se emite el reemplazo y se espera su sello. Al rescindir la operación (tipo 2) no lleva reemplazo, y una nota de crédito nunca lo lleva.
- **F26.** Una Factura se invalida hasta 3 meses después de su fecha; lo demás, hasta el décimo día hábil del mes siguiente al sello (Normativa, Cuadro 6). Los feriados no se descuentan, así que el sistema puede cerrar antes, nunca después.
- **F27.** Un crédito fiscal con notas vigentes no se invalida: primero se invalidan las notas.
- **F28.** Invalidar no devuelve dinero, no anula la venta ni regresa el producto al inventario: eso se registra aparte.
- **F29.** Si Hacienda no responde, se reintenta cada 15 minutos. El Administrador puede abrir una contingencia por caja: lo que se emita ahí se entrega al cliente como documento transitorio, sin sello.
- **F30.** Al volver el servicio, el Administrador cierra la contingencia. Se envía el evento y, cuando tiene sello, los documentos uno por uno. Hacienda da 24 horas para el evento y 72 para los documentos.
- **F31.** Un documento que pudo haber llegado a Hacienda no pasa a contingencia: se consulta hasta saberlo.
- **F32.** El evento de retorno se arma y se valida, pero no se envía: los manuales no dicen a qué dirección.
- **F33.** La venta a crédito se factura completa al firmar. Con prima, la condición es 3 (otro): la prima es un pago en efectivo y lo financiado, una cuenta por pagar del cliente con su plazo en meses. Sin prima, es 2 (a crédito).
- **F34.** Los gastos van en una segunda línea de la misma Factura. El total es el precio más los gastos, igual a la prima más lo financiado (C6). Mientras no se decida si los $35 incluyen IVA, no se factura un crédito con gastos. Si el IVA se suma, se cobra al firmar y no cambia las cuotas.
- **F35.** Cada interés y cada mora que se cobra lleva su propio documento, del mismo tipo que la venta. El abono a capital solo lleva el recibo interno. Se guardan la fecha de vencimiento y la de cobro.
- **F36.** Firmar y cobrar emiten solo si se indica la caja y el usuario puede facturar (F14). Lo que firme o cobre un vendedor queda en la lista «sin documento» para que el Administrador lo emita; el documento lleva la fecha en que se emite.
- **F37.** Para anular un contrato o un pago, primero se invalidan sus documentos. Si el plazo para invalidar ya venció, se anula igual, el documento sigue vigente y queda anotado en la auditoría.
- **F38.** Solo está programado declarar el IVA del interés al cobrarlo (F22). Si la configuración contradice el IVA del contrato, no se factura.
- **F39.** Para que Hacienda autorice a emitir hacen falta, con sello en su ambiente de pruebas: 90 Facturas, 75 créditos fiscales, 50 notas de remisión, 50 de crédito y 25 de débito, y 5 eventos de invalidación, 5 de contingencia y 5 de retorno (Manual Funcional 2.0, sección XXIV). Los sellos del simulador no cuentan.

## Sin regla

Dependen del cliente, de Josué o de Hacienda:

- Factura electrónica: si ya se emite, con qué sistema y qué se factura. Hay borradores (tipo 01 y 03, de una venta o un cobro) con los montos cobrados, sin desglose de IVA; emitir responde «pendiente».
- Si el IVA va dentro de los $35 de gastos o se suma, y si van en la misma Factura (F34). Llevan IVA (F23).
- A qué dirección se envía el Evento de Retorno (F32), que también pide 5 pruebas con sello (F39), y cómo se consulta un evento que quedó sin respuesta. Los manuales no lo dicen.
- Plazo para invalidar un crédito fiscal, nota o remisión: el Cuadro 6 dice el décimo día hábil, pero el campo 47 del Anexo V dice 1 día (4 en la remisión). Se usa el Cuadro 6; hay que confirmarlo con Hacienda.
- Si SGMotos o alguno de sus clientes es gran contribuyente. Entonces habría que calcular el 1 % de F19.
- Qué documento se emite al recoger una moto. Queda manual.
- Si SGMotos presenta el informe de inventario F-983. Si lo presenta, la Factura debe llevar el mismo código de producto; hoy va vacío.
- Cómo entran las ventas de contado en la caja y los reportes. Hoy no aparecen.
- Si la tasa y la mora cumplen la ley, incluida la Ley contra la Usura.
- Valor del tope legal vigente y cómo se compara con la tasa.
- Qué pasa con el contrato y con lo pagado cuando se recoge la moto.
- Datos reales de la empresa y de las sucursales. El seed ya trae los de la web (Metapán, Nueva Concepción y Agua Caliente); faltan dirección, teléfono y WhatsApp de cada una.
- Contenido de los documentos y del ticket.
- Contratos a 1 y 2 meses (10 de los 63 de 2026) y a 30 y 36 meses (2).
- Si se pasan los contratos del sistema anterior.

Las preguntas completas están en [`docs/por-confirmar/`](docs/por-confirmar/).

## Cambios

| Fecha      | Regla                                                       | Cambio y motivo                                                                                                                                                                                  |
| ---------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-16 | Todas                                                       | Primera versión.                                                                                                                                                                                 |
| 2026-12-16 | A1 a A8                                                     | Se programó la anulación de pagos. Se agregó A8 para que un reintento no parezca un cobro vigente.                                                                                               |
| 2026-12-16 | R1 a R11                                                    | Se programaron los reportes. Se agregaron R9 a R11 para aclarar qué suma cada uno.                                                                                                               |
| 2026-12-16 | G10                                                         | Se agregó el límite de intentos de login.                                                                                                                                                        |
| 2026-12-16 | G5, G6, M4, C8, C12, P10, R8                                | Rodrigo pidió los roles Gerente y Cajero. Falta que el cliente confirme sus permisos.                                                                                                            |
| 2026-12-16 | G4, G11, M7, C3 a C6, C9, C13 a C16, K11, K12, P3 a P5, P10 | Rodrigo confirmó el brief nuevo, con IVA de 13 % y los $35 de gastos. Los datos del sistema anterior lo respaldan. Se crearon las tablas.                                                        |
| 2026-12-16 | C5, C13, P3                                                 | Se programaron los métodos FIJO y SALDO, y el IVA en el interés y la mora. Los tres casos del brief y los tres contratos reales dan el mismo resultado.                                          |
| 2026-12-21 | G5, G6, M4, C12, R8                                         | Se pasó a dos roles, Administrador y Vendedor, por pedido del equipo. Antes había Gerente y Cajero (los pidió Rodrigo); el seed los convierte en vendedores.                                     |
| 2026-12-21 | U1 a U5, M8, J1 a J3                                        | Se programaron usuarios, sucursales para la web, borrado de motos y cierre de caja.                                                                                                              |
| 2026-12-21 | L1 a L3                                                     | Se agregó el inventario de electrodomésticos, a pedido del equipo. No había regla.                                                                                                               |
| 2026-12-22 | W1 a W3, E1                                                 | Se agregaron el catálogo de la web y el estado de pago de los clientes, a pedido del equipo.                                                                                                     |
| 2026-12-22 | F1 a F6                                                     | Se agregó la base de la factura electrónica, aprobada por el equipo. Aún no emite.                                                                                                               |
| 2026-12-22 | F7 a F14, L3                                                | Se programó la Factura de contado, probada solo con un simulador.                                                                                                                                |
| 2026-12-22 | F15 a F20                                                   | Se programaron el crédito fiscal y las notas, probados solo con un simulador. El equipo confirmó el IVA del interés y de la mora, y la calculadora anterior da la misma cuota ($266.59).         |
| 2026-12-22 | F11, F21 a F32                                              | Se programaron la invalidación, la contingencia y el borrador del retorno, probados solo con un simulador. El equipo confirmó los precios con IVA, el IVA del interés al cobrar y el de los $35. |
| 2026-12-22 | F33 a F38, K9, A1                                           | Se programaron la Factura de la venta a crédito y los documentos de interés y mora, probados solo con un simulador.                                                                              |
| 2026-12-22 | F39                                                         | Se agregó el script de pruebas mínimas. Solo ha corrido contra el simulador.                                                                                                                     |
| 2026-12-22 | M5                                                          | A una moto vendida sin color se le puede agregar. Sin eso, un contrato ya firmado no se podría facturar.                                                                                         |
| 2026-12-22 | F8                                                          | La razón social es un dato fiscal aparte. Antes salía el nombre interno de la empresa, SGMotos.                                                                                                  |
| 2026-12-23 | M5, G5                                                      | Al firmar se puede agregar el color que falta, y el vendedor lee los códigos de Hacienda para la dirección del cliente. Lo pidió el equipo del frontend.                                         |
| 2026-12-23 | C2, C4, C6, C17, C18                                        | La tasa y los gastos se pueden negociar en la cotización. El equipo informó que Rodrigo lo aprobó. Faltan los límites.                                                                           |
| 2026-12-23 | M9, W4                                                      | Se agregaron las marcas de motos con su logo, a pedido del equipo. Lleva una tabla nueva: falta que Rodrigo apruebe la migración.                                                                |
