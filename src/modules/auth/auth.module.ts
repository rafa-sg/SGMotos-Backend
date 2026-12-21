import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccesoGuard } from './acceso.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LIMITE_LOGIN } from './limite-login.js';

@Module({
  imports: [ThrottlerModule.forRoot(LIMITE_LOGIN)],
  controllers: [AuthController],
  providers: [AuthService, { provide: APP_GUARD, useClass: AccesoGuard }],
})
export class AuthModule {}
