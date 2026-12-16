# Fase 4: cobrar y facturar

Marca cada punto al confirmarlo y escribe la respuesta debajo.

## Instrucciones para la IA

Si ayudas a alguien del equipo, es posible que no haya leído este documento.
Aplica esto cuando la tarea trate de cobros, abonos, mora, tickets, reportes o factura electrónica.

1. **Avisa antes de programar.** Di en pocas líneas qué preguntas sin marcar afectan la tarea y qué hace hoy el sistema.
2. **Usa `REGLAS.md`.** Sus reglas provisionales permiten avanzar sin la respuesta del cliente; di cuáles usaste. Si falta una, propón la más sencilla y anótala allí como provisional. Lo que está en «Sin regla» no se supone: pregunta.
3. **Anota solo lo confirmado.** Cuando la persona te diga que el cliente o el equipo ya respondió, escribe la respuesta con la fecha y quién la dio, y marca la casilla. Actualiza también `REGLAS.md`. No la marques por tu cuenta: una regla provisional no es una respuesta del cliente.
4. **Compara la respuesta con el código.** Si el sistema hace algo distinto, dilo y propón el cambio antes de hacerlo.
5. **No escribas datos reales de clientes** aquí, en el código ni en las pruebas: nombres, DUI, NIT, teléfonos o direcciones.
6. **Respeta las áreas.** Solo Rodrigo cambia las tablas, siempre con una migración.

Código relacionado: `src/modules/pagos/`, `reportes/` y `facturas/`.

**Importante en esta fase:** Por ahora no se permiten el descuento de mora ni los pagos con otra fecha (reglas P8 y P9). No los programes mientras esas reglas no cambien. La factura electrónica no tiene regla: espera la respuesta.

## Preguntar al cliente

### Cobro de cuotas

- [ ] **Abono extra a capital.** Si alguien paga más que su cuota, ¿se quitan cuotas del final o baja el monto de cada una? ¿Se perdona el interés de esos meses?
  - Regla P5: lo que sobra abona a capital. Con centavos, el sistema anterior lo descuenta de la última cuota. Falta saber qué hace con montos grandes.
  - Hoy el sistema: lo que sobra adelanta las cuotas siguientes, con su interés.
  - Respuesta:
- [ ] **«Pagar todo».** Si el cliente cancela antes de tiempo, ¿paga los intereses de los meses que faltan?
  - Hoy el sistema: sí, cobra capital e intereses de todas las cuotas.
  - Respuesta:
- [ ] **«Aplicar descuento» en la mora.** ¿Quién puede quitarla o rebajarla? ¿Debe escribir un motivo? En diciembre de 2026 se cobró una mora de $0.86 en vez de $3.49.
  - Hoy el sistema: no se puede.
  - Respuesta:
- [ ] **«Registrar pago con esta fecha».** ¿Cuándo se usa y quién puede hacerlo? ¿La mora se calcula con esa fecha?
  - Hoy el sistema: todo pago lleva la fecha y hora reales.
  - Respuesta:
- [ ] **Si un cliente paga en otra sucursal, ¿a cuál se le cuenta el cobro?**
  - Regla P10: se puede cobrar en cualquier sucursal.
  - Hoy el sistema: todavía solo se cobra en la propia.
  - Respuesta:
- [ ] **Al recoger una moto, ¿qué pasa con el contrato y con lo pagado?** ¿Se puede seguir cobrando? ¿La moto se vuelve a vender?
  - Respuesta:
- [ ] **¿Qué formas de pago aceptan?** Efectivo, transferencia, remesa, tarjeta.
  - Hoy el sistema: solo registra efectivo recibido y cambio.
  - Respuesta:
- [ ] **¿Qué se registra en «Otros pagos»?**
  - Hoy el sistema: no los incluye.
  - Respuesta:
- [ ] **Al anular un pago, ¿se devuelve el dinero?** ¿Hasta cuándo se puede anular?
  - Hoy el sistema: solo el administrador anula, sin límite de días y empezando por el último pago. No registra la devolución.
  - Respuesta:
- [ ] **¿Se necesita apertura y cierre de caja?** El sistema anterior lo tiene.
  - Respuesta:
- [ ] **¿Qué lleva el ticket y en qué impresora sale?** Pedir una foto sin datos de clientes.
  - Respuesta:

### Factura electrónica

- [ ] **¿SGMotos ya emite factura electrónica?** ¿Con qué sistema o proveedor?
  - Respuesta:
- [ ] **¿Qué se factura y cuándo?** La moto completa al firmar, la prima, cada cuota, los intereses o la mora.
  - Respuesta:

### Reportes

- [ ] **¿Qué reportes usan hoy?** Pedir un ejemplo de cada uno, sin datos de clientes.
  - Respuesta:
- [ ] **En los reportes, ¿dónde van la mora y los $35 de gastos?**
  - Hoy el sistema: guarda la mora aparte del capital y del interés. Los gastos son parte del capital financiado.
  - Respuesta:
- [ ] **¿La prima debe sumarse en el reporte de cobros?**
  - Hoy el sistema: no. Sale en el reporte de ventas.
  - Respuesta:

## Verificar en el equipo

- [ ] Josué: averiguar en Hacienda los pasos, pruebas y plazos para emitir factura electrónica.
- [ ] Rafael: generar una `claveIdempotencia` por cada cobro y reutilizarla si se reintenta.
- [ ] Todos: la mora total puede diferir $0.01 del sistema anterior. El nuevo suma la mora redondeada de cada cuota.
