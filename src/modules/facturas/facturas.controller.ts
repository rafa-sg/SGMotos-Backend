import {
  Body,
  Controller,
  Get,
  NotImplementedException,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { PaginaDto } from '../../common/validacion.js';
import {
  aFactura,
  aFacturaResumen,
  CrearFacturaDto,
  FacturaRespuesta,
  ListaFacturas,
} from './facturas.dto.js';
import { FacturasService } from './facturas.service.js';

@ApiTags('facturas')
@Controller('facturas')
export class FacturasController {
  constructor(private readonly facturas: FacturasService) {}

  /** Busca por cliente, documento o número de control */
  @Get()
  @Permiso('facturas.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: PaginaDto,
  ): Promise<ListaFacturas> {
    const { datos, total } = await this.facturas.listar(usuario, filtros);
    return { datos: datos.map(aFacturaResumen), total };
  }

  @Get(':id')
  @Permiso('facturas.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<FacturaRespuesta> {
    return aFactura(await this.facturas.obtener(usuario, id));
  }

  /** Crea el DTE en borrador a partir de una venta o de un cobro */
  @Post()
  @Permiso('facturas.crear')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearFacturaDto,
  ): Promise<FacturaRespuesta> {
    return aFactura(await this.facturas.crear(usuario, dto));
  }

  /** Envía el DTE a Hacienda. Todavía no está disponible: responde 501 */
  @Post(':id/emitir')
  @Permiso('facturas.crear')
  emitir(): never {
    throw new NotImplementedException(
      'Falta la conexión con Hacienda para emitir',
    );
  }
}
