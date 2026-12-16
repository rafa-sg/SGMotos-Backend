import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccesoGuard } from './acceso.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({
  controllers: [AuthController],
  providers: [AuthService, { provide: APP_GUARD, useClass: AccesoGuard }],
})
export class AuthModule {}
