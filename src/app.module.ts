import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './modules/auth/auth.module.js';
import { ClientesModule } from './modules/clientes/clientes.module.js';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module.js';
import { ContratosModule } from './modules/contratos/contratos.module.js';
import { CotizacionesModule } from './modules/cotizaciones/cotizaciones.module.js';
import { MotosModule } from './modules/motos/motos.module.js';
import { PagosModule } from './modules/pagos/pagos.module.js';
import { PlanesModule } from './modules/planes/planes.module.js';
import { ReportesModule } from './modules/reportes/reportes.module.js';
import { SucursalesModule } from './modules/sucursales/sucursales.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    SucursalesModule,
    PlanesModule,
    ConfiguracionModule,
    MotosModule,
    ClientesModule,
    CotizacionesModule,
    ContratosModule,
    PagosModule,
    ReportesModule,
  ],
})
export class AppModule {}
