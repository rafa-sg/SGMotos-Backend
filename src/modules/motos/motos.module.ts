import { Module } from '@nestjs/common';
import { MotosController } from './motos.controller.js';

@Module({ controllers: [MotosController] })
export class MotosModule {}
