import { Module } from '@nestjs/common';
import { ColaDteService } from './cola.service.js';
import { ConfiguracionFiscalController } from './configuracion-fiscal.controller.js';
import { DteController } from './dte.controller.js';
import { DteService } from './dte.service.js';
import { EmisionService } from './emision.service.js';
import { EventosController } from './eventos.controller.js';
import { EventosService } from './eventos.service.js';
import { HaciendaCliente } from './hacienda.js';

@Module({
  // EventosController va antes: dte/eventos no es un dte/:id.
  controllers: [
    EventosController,
    DteController,
    ConfiguracionFiscalController,
  ],
  providers: [
    DteService,
    EventosService,
    EmisionService,
    ColaDteService,
    HaciendaCliente,
  ],
  exports: [EmisionService],
})
export class DteModule {}
