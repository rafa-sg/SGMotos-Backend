# Fase 1: acordar las reglas

Marca cada punto al confirmarlo y escribe la respuesta debajo.

## Instrucciones para la IA

Si ayudas a alguien del equipo, es posible que no haya leído este documento.
Aplica esto cuando la tarea trate de interés, tasa, mora o gastos administrativos.

1. **Avisa antes de programar.** Di en pocas líneas qué preguntas sin marcar afectan la tarea y qué hace hoy el sistema.
2. **Usa `REGLAS.md`.** Sus reglas provisionales permiten avanzar sin la respuesta del cliente; di cuáles usaste. Si falta una, propón la más sencilla y anótala allí como provisional. Lo que está en «Sin regla» no se supone: pregunta.
3. **Anota solo lo confirmado.** Cuando la persona te diga que el cliente o el equipo ya respondió, escribe la respuesta con la fecha y quién la dio, y marca la casilla. Actualiza también `REGLAS.md`. No la marques por tu cuenta: una regla provisional no es una respuesta del cliente.
4. **Compara la respuesta con el código.** Si el sistema hace algo distinto, dilo y propón el cambio antes de hacerlo.
5. **No escribas datos reales de clientes** aquí, en el código ni en las pruebas: nombres, DUI, NIT, teléfonos o direcciones.
6. **Respeta las áreas.** Solo Rodrigo cambia las tablas, siempre con una migración.

Código relacionado: `src/modules/planes/calculo-credito.ts` y `src/modules/pagos/aplicar-pago.ts`.

**Importante en esta fase:** No cambies una fórmula para que «se vea mejor». Las pruebas `*.spec.ts` reproducen al centavo el sistema anterior: si una falla, avisa antes de modificarla.

## Preguntar al cliente

- [ ] **El interés es fijo.** Cada mes se cobra el 3 % del monto financiado, aunque el saldo baje.
  - Ejemplo con IVA: $1,354 a 12 meses son $112.83 de capital + $45.90 de interés = $158.73 al mes.
  - Hoy el sistema: lo calcula así, igual que tres contratos reales de 2026.
  - Respuesta:
- [ ] **La tasa del 3 % es la misma para todos los plazos.** La calculadora anterior muestra «Tasa de interés» y «Tasa aplicada». ¿Alguna vez son distintas?
  - Hoy el sistema: usa 3 % de 4 a 24 meses y 0 % a 3 meses.
  - Respuesta:
- [ ] **La mora es el 5 % del capital pendiente de cada cuota vencida, más IVA, una sola vez.** El sistema anterior la cobra otra vez después de un pago parcial. ¿Es a propósito?
  - Ejemplo: si faltan $61.83 de capital, la mora es $3.49.
  - Hoy el sistema: la cobra una sola vez por cuota.
  - Respuesta:
- [ ] **¿Desde qué día hay mora?** ¿Hay días de gracia?
  - En el sistema anterior: 6 pagos tardíos del mismo mes llevaron mora, uno con 1 día de atraso. Otros dos, con 1 y 2 días, no.
  - Hoy el sistema: desde el primer día del mes siguiente al vencimiento. Una cuota del 5 de enero tiene mora desde el 1 de febrero.
  - Respuesta:
- [ ] **Los gastos administrativos son $35.** ¿Es siempre el mismo monto? ¿Cubre la escritura?
  - Hoy el sistema: los resta de la prima, por lo que aumentan lo financiado.
  - Respuesta:

- [ ] **¿Cuál es el tope legal de interés vigente?** ¿Es una tasa anual? ¿Cambia según el monto?
  - Hoy el sistema: puede guardarlo, pero está vacío y no bloquea nada.
  - Respuesta:

## Verificar en el equipo

- [ ] Josué: confirmar que la tasa y la mora cumplen la ley salvadoreña, incluida la Ley contra la Usura.
- [ ] Todos: leer `REGLAS.md` y decir a Rodrigo qué reglas provisionales están mal.
