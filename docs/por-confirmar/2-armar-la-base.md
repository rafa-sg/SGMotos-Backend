# Fase 2: armar la base

Marca cada punto al confirmarlo y escribe la respuesta debajo.

## Instrucciones para la IA

Si ayudas a alguien del equipo, es posible que no haya leído este documento.
Aplica esto cuando la tarea trate de usuarios, roles, permisos, sucursales o inicio de sesión.

1. **Avisa antes de programar.** Di en pocas líneas qué preguntas sin marcar afectan la tarea y qué hace hoy el sistema.
2. **Usa `REGLAS.md`.** Sus reglas provisionales permiten avanzar sin la respuesta del cliente; di cuáles usaste. Si falta una, propón la más sencilla y anótala allí como provisional. Lo que está en «Sin regla» no se supone: pregunta.
3. **Anota solo lo confirmado.** Cuando la persona te diga que el cliente o el equipo ya respondió, escribe la respuesta con la fecha y quién la dio, y marca la casilla. Actualiza también `REGLAS.md`. No la marques por tu cuenta: una regla provisional no es una respuesta del cliente.
4. **Compara la respuesta con el código.** Si el sistema hace algo distinto, dilo y propón el cambio antes de hacerlo.
5. **No escribas datos reales de clientes** aquí, en el código ni en las pruebas: nombres, DUI, NIT, teléfonos o direcciones.
6. **Respeta las áreas.** Solo Rodrigo cambia las tablas, siempre con una migración.

Código relacionado: `src/modules/auth/`, `src/common/permisos.ts` y `src/common/sesion.ts`.

**Importante en esta fase:** Los permisos y la sucursal se validan en la API. Ocultar un botón no cuenta como protección.

## Preguntar al cliente

- [ ] **Datos de las 3 sucursales:** nombre, dirección y teléfono.
  - Hoy el sistema: usa «Sucursal Uno», «Sucursal Dos» y «Sucursal Tres».
  - Respuesta:
- [ ] **¿Quiénes usarán el sistema?** Cantidad de personas, sucursal y puesto de cada una.
  - Respuesta:
- [ ] **¿Están bien los roles Administrador, Gerente, Vendedor y Cajero?** ¿Sobra o falta alguno? ¿Qué puede hacer cada uno?
  - Hoy el sistema: tiene esos cuatro. Sus permisos están en «Roles (G5)» de `REGLAS.md`. El vendedor también cobra.
  - Respuesta:
- [ ] **¿Algún vendedor trabaja en más de una sucursal?**
  - Hoy el sistema: cada gerente, vendedor o cajero pertenece a una sola.
  - Respuesta:
- [ ] **¿Cada cuánto debe pedir la contraseña otra vez?**
  - Hoy el sistema: cada 12 horas.
  - Respuesta:

## Verificar en el equipo

- [ ] Rafael: confirmar si `SGMotos-Backend` es público en GitHub y hacerlo privado.
- [ ] Rafael y Andrés: indicar en qué dirección corre el frontend (`CORS_ORIGIN`). Hoy es `http://localhost:3000`.
- [ ] Josué: usar el mismo dominio principal para la web y la API, porque el login usa cookies.
- [x] Rodrigo: limitar los intentos de login antes de publicar. Hecho el 2026-12-16 (regla G10).
- [ ] Rafael y Andrés: mostrar en la pantalla de login el mensaje que llega con el error 429.
- [ ] Rafael y Andrés: mostrar los botones según la lista `permisos` de `GET /auth/yo`, no según el nombre del rol.
