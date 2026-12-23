import { Module } from '@nestjs/common';
import { DteModule } from '../dte/dte.module.js';
import { VentasModule } from '../ventas/ventas.module.js';
import { ContratosController } from './contratos.controller.js';
import { ContratosService } from './contratos.service.js';

@Module({
  imports: [DteModule, VentasModule],
  controllers: [ContratosController],
  providers: [ContratosService],
  exports: [ContratosService],
})
export class ContratosModule {}
