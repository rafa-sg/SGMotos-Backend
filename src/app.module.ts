import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ArticulosModule } from './modules/articulos/articulos.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CajaModule } from './modules/caja/caja.module.js';
import { CatalogoModule } from './modules/catalogo/catalogo.module.js';
import { ClientesModule } from './modules/clientes/clientes.module.js';
import { ConfiguracionModule } from './modules/configuracion/configuracion.module.js';
import { ContratosModule } from './modules/contratos/contratos.module.js';
import { DteModule } from './modules/dte/dte.module.js';
import { FacturasModule } from './modules/facturas/facturas.module.js';
import { CotizacionesModule } from './modules/cotizaciones/cotizaciones.module.js';
import { MotosModule } from './modules/motos/motos.module.js';
import { PagosModule } from './modules/pagos/pagos.module.js';
import { PlanesModule } from './modules/planes/planes.module.js';
import { ReportesModule } from './modules/reportes/reportes.module.js';
import { SucursalesModule } from './modules/sucursales/sucursales.module.js';
import { UsuariosModule } from './modules/usuarios/usuarios.module.js';
import { VentasModule } from './modules/ventas/ventas.module.js';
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
    UsuariosModule,
    CajaModule,
    FacturasModule,
    DteModule,
    VentasModule,
    ArticulosModule,
    CatalogoModule,
  ],
})
export class AppModule {}
