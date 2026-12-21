# Fase 3: cotizar y contratar

Marca cada punto al confirmarlo y escribe la respuesta debajo.

## Instrucciones para la IA

Si ayudas a alguien del equipo, es posible que no haya leído este documento.
Aplica esto cuando la tarea trate de cotizaciones, clientes, motos, planes o contratos.

1. **Avisa antes de programar.** Di en pocas líneas qué preguntas sin marcar afectan la tarea y qué hace hoy el sistema.
2. **Usa `REGLAS.md`.** Sus reglas provisionales permiten avanzar sin la respuesta del cliente; di cuáles usaste. Si falta una, propón la más sencilla y anótala allí como provisional. Lo que está en «Sin regla» no se supone: pregunta.
3. **Anota solo lo confirmado.** Cuando la persona te diga que el cliente o el equipo ya respondió, escribe la respuesta con la fecha y quién la dio, y marca la casilla. Actualiza también `REGLAS.md`. No la marques por tu cuenta: una regla provisional no es una respuesta del cliente.
4. **Compara la respuesta con el código.** Si el sistema hace algo distinto, dilo y propón el cambio antes de hacerlo.
5. **No escribas datos reales de clientes** aquí, en el código ni en las pruebas: nombres, DUI, NIT, teléfonos o direcciones.
6. **Respeta las áreas.** Solo Rodrigo cambia las tablas, siempre con una migración.

Código relacionado: `src/modules/cotizaciones/`, `clientes/`, `motos/`, `planes/` y `contratos/`.

**Importante en esta fase:** La prima mínima del 10 % es un valor inventado. Dilo siempre que aparezca en una pantalla, un texto o una prueba.

## Preguntar al cliente

### Cotización

- [ ] **¿Cuál es la prima mínima de cada modelo?** ¿Es un porcentaje o un monto?
  - Hoy el sistema: 10 % del precio. **Es un valor inventado.**
  - Respuesta:
- [ ] **¿El plan de 3 meses sin intereses también paga los $35 de gastos?**
  - Hoy el sistema: sí.
  - Respuesta:
- [ ] **¿Se seguirán haciendo contratos a 1, 2, 30 o 36 meses?** En 2026 hubo 10 a 1 o 2 meses, y 2 a 30 o 36.
  - Hoy el sistema: ofrece 3 meses y de 4 a 24.
  - Respuesta:
- [ ] **¿Qué fechas de inicio y fin tiene la promoción de 3 meses?**
  - Respuesta:
- [ ] **¿Quién puede marcar «Sin gastos»?**
  - Hoy el sistema: cualquiera que cotice.
  - Respuesta:
- [ ] **¿El vendedor puede cambiar el precio de una moto al cotizar?**
  - Hoy el sistema: no. Usa el precio de la ficha de la moto.
  - Respuesta:
- [ ] **¿Cuántos días vale una cotización?**
  - Hoy el sistema: no vence, pero si cambian el precio o las condiciones hay que hacer otra.
  - Respuesta:
- [ ] **¿El vendedor puede eliminar sus cotizaciones?**
  - Hoy el sistema: el administrador y el gerente.
  - Respuesta:

### Clientes y motos

- [ ] **¿Un cliente puede comprar en dos sucursales?**
  - Hoy el sistema: pertenece a la sucursal que lo registró. Otra sucursal no lo ve ni puede registrarlo con el mismo DUI.
  - Respuesta:
- [ ] **¿Quién registra las motos y cambia sus precios?**
  - Hoy el sistema: el administrador y el gerente.
  - Respuesta:
- [ ] **¿Las motos se trasladan entre sucursales?**
  - Hoy el sistema: no permite cambiar la sucursal de una moto.
  - Respuesta:

### Contrato

- [ ] **¿Qué datos son obligatorios para firmar?** ¿Y cuántas referencias personales y familiares?
  - Hoy el sistema: solo exige nombre y DUI. Todavía no guarda referencias.
  - Respuesta:
- [ ] **¿Cuándo vence la primera cuota?** ¿El cliente puede elegir el día de pago?
  - Hoy el sistema: un mes después de la firma, o la fecha que elija el vendedor.
  - Respuesta:
- [ ] **Al anular un contrato, ¿qué pasa con la prima y las cuotas ya pagadas?**
  - Hoy el sistema: conserva los pagos, no registra devoluciones y deja la moto disponible.
  - Respuesta:
- [ ] **¿Se puede anular un contrato ya pagado por completo?**
  - Hoy el sistema: no.
  - Respuesta:
- [ ] **¿Qué documentos salen en «Generar documentos»?** Pedir un ejemplo vacío de cada uno.
  - Respuesta:
- [ ] **¿Para qué se usan «Contrato antiguo», «Trato especial» y «Reestructurar crédito»?** ¿Se necesitan en el sistema nuevo?
  - Hoy el sistema: no los incluye.
  - Respuesta:

## Verificar en el equipo

- [ ] Todos: confirmar que la cotización hace de borrador. Se puede eliminar hasta que se firma; después solo se anula.
- [ ] Todos: recordar que el negocio quiere vender más que motos. Por ahora solo se cotizan motos.
