import { minutes, type ThrottlerModuleOptions } from '@nestjs/throttler';
import type { Request } from 'express';

const VENTANA = minutes(15);
export const INTENTOS_POR_USUARIO = 10;
export const INTENTOS_POR_CONEXION = 30;

/** Igual que lo busca el login: " Admin" y "admin" son el mismo usuario. */
function usuarioPedido(request: Request): string {
  const cuerpo = request.body as { usuario?: unknown } | undefined;
  return typeof cuerpo?.usuario === 'string'
    ? cuerpo.usuario.trim().toLowerCase().slice(0, 50)
    : '';
}

/**
 * El primer límite cuenta por usuario y conexión, para que nadie bloquee desde
 * fuera la cuenta de otra persona. El segundo frena a quien prueba muchos
 * usuarios. Se guardan en memoria: se reinician con el servidor.
 */
export const LIMITE_LOGIN: ThrottlerModuleOptions = {
  throttlers: [
    {
      name: 'usuario',
      ttl: VENTANA,
      limit: INTENTOS_POR_USUARIO,
      generateKey: (contexto, conexion, nombre) => {
        const request = contexto.switchToHttp().getRequest<Request>();
        return `${nombre}:${conexion}:${usuarioPedido(request)}`;
      },
    },
    { name: 'conexion', ttl: VENTANA, limit: INTENTOS_POR_CONEXION },
  ],
  errorMessage: (_, { timeToBlockExpire }) => {
    const minutos = Math.max(1, Math.ceil(timeToBlockExpire / 60));
    return `Demasiados intentos. Vuelve a probar en ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}`;
  },
};
