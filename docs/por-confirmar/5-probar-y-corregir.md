# Fase 5: probar y corregir

Marca cada punto al confirmarlo y escribe la respuesta debajo.

## Instrucciones para la IA

Si ayudas a alguien del equipo, es posible que no haya leído este documento.
Aplica esto cuando la tarea trate de pruebas, comparaciones con el sistema anterior o corrección de errores.

1. **Avisa antes de programar.** Di en pocas líneas qué preguntas sin marcar afectan la tarea y qué hace hoy el sistema.
2. **Usa `REGLAS.md`.** Sus reglas provisionales permiten avanzar sin la respuesta del cliente; di cuáles usaste. Si falta una, propón la más sencilla y anótala allí como provisional. Lo que está en «Sin regla» no se supone: pregunta.
3. **Anota solo lo confirmado.** Cuando la persona te diga que el cliente o el equipo ya respondió, escribe la respuesta con la fecha y quién la dio, y marca la casilla. Actualiza también `REGLAS.md`. No la marques por tu cuenta: una regla provisional no es una respuesta del cliente.
4. **Compara la respuesta con el código.** Si el sistema hace algo distinto, dilo y propón el cambio antes de hacerlo.
5. **No escribas datos reales de clientes** aquí, en el código ni en las pruebas: nombres, DUI, NIT, teléfonos o direcciones.
6. **Respeta las áreas.** Solo Rodrigo cambia las tablas, siempre con una migración.

Código relacionado: `test/` y los archivos `*.spec.ts`.

**Importante en esta fase:** Si un contrato real no coincide con el sistema nuevo, muestra la diferencia y pregunta cuál es el correcto. No ajustes el código ni la prueba solo para que pase.

## Preguntar al cliente

- [ ] **Tres contratos reales para comparar, sin nombre, DUI ni teléfono.** Precio, prima, gastos, tasa, meses, cuota y pagos hechos.
  - Uno al día.
  - Uno con cuotas vencidas y mora.
  - Uno con un abono extra o cancelado antes de tiempo.
  - Respuesta:
- [ ] **¿Quién de SGMotos probará el sistema y dará el visto bueno?**
  - Respuesta:
- [ ] **Saldos negativos.** El sistema anterior muestra al menos un contrato con capital restante negativo. ¿Es dinero a favor del cliente o un error?
  - Hoy el sistema: no permite cobrar más que la deuda.
  - Respuesta:

## Verificar en el equipo

- [ ] Josué: comparar los tres contratos con el sistema nuevo, cuota por cuota.
- [ ] Rodrigo: convertir esos tres contratos en pruebas automáticas.
- [ ] Josué: comprobar desde Swagger que un vendedor no ve otra sucursal ni anula.
- [ ] Rafael y Andrés: revisar las pantallas en un monitor de 1920 × 1080.
