import { Module } from '@nestjs/common';
import { PlanesController } from './planes.controller.js';

@Module({ controllers: [PlanesController] })
export class PlanesModule {}
