import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import {
  Publico,
  SoloSesion,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { COOKIE_SESION } from './acceso.guard.js';
import { LoginDto, UsuarioRespuesta } from './auth.dto.js';
import { AuthService, DURACION_SESION_MS } from './auth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookie: CookieOptions;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService,
  ) {
    this.cookie = {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.get('NODE_ENV') === 'production',
      path: '/',
    };
  }

  /** Inicia sesión y deja la cookie httpOnly. Con demasiados intentos responde 429 */
  @Post('login')
  @HttpCode(200)
  @Publico()
  @UseGuards(ThrottlerGuard)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<UsuarioRespuesta> {
    const { token, usuario } = await this.auth.iniciar(dto);
    respuesta.cookie(COOKIE_SESION, token, {
      ...this.cookie,
      maxAge: DURACION_SESION_MS,
    });
    return usuario;
  }

  /** Cierra la sesión actual */
  @Post('logout')
  @HttpCode(204)
  @SoloSesion()
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    const cookies = request.cookies as Record<string, unknown>;
    await this.auth.cerrar(cookies[COOKIE_SESION]);
    respuesta.clearCookie(COOKIE_SESION, this.cookie);
  }

  /** Usuario de la sesión, con sus permisos */
  @Get('yo')
  @SoloSesion()
  yo(@UsuarioActual() usuario: UsuarioSesion): UsuarioRespuesta {
    return usuario;
  }
}
