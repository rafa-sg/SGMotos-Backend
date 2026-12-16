import { Module } from '@nestjs/common';
import { MotosController } from './motos.controller.js';
import { MotosService } from './motos.service.js';

@Module({ controllers: [MotosController], providers: [MotosService] })
export class MotosModule {}
