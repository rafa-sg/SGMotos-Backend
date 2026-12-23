import { Module } from '@nestjs/common';
import {
  CatalogoController,
  ModelosController,
} from './catalogo.controller.js';
import { CatalogoService } from './catalogo.service.js';
import { MarcasController } from './marcas.controller.js';
import { MarcasService } from './marcas.service.js';

@Module({
  controllers: [ModelosController, MarcasController, CatalogoController],
  providers: [CatalogoService, MarcasService],
})
export class CatalogoModule {}
