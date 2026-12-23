import { Module } from '@nestjs/common';
import { DteModule } from '../dte/dte.module.js';
import { CreditoService } from './credito.service.js';
import { VentasController } from './ventas.controller.js';
import { VentasService } from './ventas.service.js';

@Module({
  imports: [DteModule],
  controllers: [VentasController],
  providers: [VentasService, CreditoService],
  exports: [CreditoService],
})
export class VentasModule {}
