import { Module } from '@nestjs/common';
import { DteModule } from '../dte/dte.module.js';
import { VentasModule } from '../ventas/ventas.module.js';
import { PagosController } from './pagos.controller.js';
import { PagosService } from './pagos.service.js';

@Module({
  imports: [DteModule, VentasModule],
  controllers: [PagosController],
  providers: [PagosService],
})
export class PagosModule {}
