import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ACCESO,
  type Acceso,
  type RequestConUsuario,
} from '../../common/sesion.js';
import { AuthService } from './auth.service.js';

export const COOKIE_SESION = 'sgmotos_sesion';

@Injectable()
export class AccesoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const acceso = this.reflector.get<Acceso | undefined>(
      ACCESO,
      contexto.getHandler(),
    );
    if (acceso === 'PUBLICO') return true;

    const request = contexto.switchToHttp().getRequest<RequestConUsuario>();
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const usuario = await this.auth.usuarioDe(cookies?.[COOKIE_SESION]);
    if (!usuario) throw new UnauthorizedException('Inicia sesión');
    request.usuario = usuario;

    if (acceso === 'SOLO_SESION') return true;
    if (!acceso || !usuario.permisos.includes(acceso)) {
      throw new ForbiddenException('No tienes permiso para esta acción');
    }
    return true;
  }
}
