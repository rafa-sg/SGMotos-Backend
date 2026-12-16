# Fase 6: subir al servidor

Marca cada punto al confirmarlo y escribe la respuesta debajo.

## Instrucciones para la IA

Si ayudas a alguien del equipo, es posible que no haya leído este documento.
Aplica esto cuando la tarea trate de servidor, dominio, copias de seguridad, migración de datos o usuarios reales.

1. **Avisa antes de programar.** Di en pocas líneas qué preguntas sin marcar afectan la tarea y qué hace hoy el sistema.
2. **Usa `REGLAS.md`.** Sus reglas provisionales permiten avanzar sin la respuesta del cliente; di cuáles usaste. Si falta una, propón la más sencilla y anótala allí como provisional. Lo que está en «Sin regla» no se supone: pregunta.
3. **Anota solo lo confirmado.** Cuando la persona te diga que el cliente o el equipo ya respondió, escribe la respuesta con la fecha y quién la dio, y marca la casilla. Actualiza también `REGLAS.md`. No la marques por tu cuenta: una regla provisional no es una respuesta del cliente.
4. **Compara la respuesta con el código.** Si el sistema hace algo distinto, dilo y propón el cambio antes de hacerlo.
5. **No escribas datos reales de clientes** aquí, en el código ni en las pruebas: nombres, DUI, NIT, teléfonos o direcciones.
6. **Respeta las áreas.** Solo Rodrigo cambia las tablas, siempre con una migración.

Código relacionado: `prisma/migrations/`, `docker-compose.yml` y `.env.example`.

**Importante en esta fase:** No publiques, no ejecutes migraciones en el servidor ni cargues datos reales sin que Rodrigo y Josué lo aprueben en ese momento. Nunca ejecutes `pnpm db:seed` en el servidor.

## Preguntar al cliente

- [ ] **¿Se pasan los contratos del sistema anterior?** Son unos 342. ¿Todos o solo los que tienen saldo?
  - Hoy el sistema: empieza vacío.
  - Respuesta:
- [ ] **¿Qué día se cambia de sistema?** ¿Se usarán los dos a la vez unos días?
  - Respuesta:
- [ ] **¿Tienen dominio y servidor?** ¿Quién los paga y administra?
  - Respuesta:
- [ ] **¿Qué hacen si se va el internet en una sucursal?**
  - Hoy el sistema: necesita conexión para cotizar y cobrar.
  - Respuesta:
- [ ] **Datos de la empresa para documentos:** nombre legal, NIT, NRC, dirección, teléfono y logo.
  - Respuesta:

## Verificar en el equipo

- [ ] Josué: copias de seguridad diarias, y probar que se pueden restaurar.
- [ ] Josué: usar HTTPS y `NODE_ENV=production`. Sin eso, la cookie de sesión no queda protegida.
- [ ] Josué: definir `PROXY_CONFIABLE` si la API queda detrás de un proxy como Nginx. Sin eso, todas las sucursales comparten un mismo límite de login.
- [ ] Rodrigo: crear los usuarios reales con contraseñas propias, sin los datos inventados.
- [ ] Rodrigo: si se pasan contratos, revisar los DUI repetidos o incompletos del sistema anterior.
