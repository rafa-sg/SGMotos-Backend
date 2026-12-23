import {
  Body,
  Controller,
  Get,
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
import {
  aVenta,
  BuscarVentasDto,
  CrearVentaDto,
  ListaVentas,
  SinDocumento,
  SinDocumentoDto,
  VentaRespuesta,
} from './ventas.dto.js';
import { CreditoService } from './credito.service.js';
import { VentasService } from './ventas.service.js';

@ApiTags('ventas')
@Controller('ventas')
export class VentasController {
  constructor(
    private readonly ventas: VentasService,
    private readonly credito: CreditoService,
  ) {}

  /** Busca en lo vendido: marca, modelo, chasis o serie */
  @Get()
  @Permiso('facturas.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarVentasDto,
  ): Promise<ListaVentas> {
    const { datos, total } = await this.ventas.listar(usuario, filtros);
    return { datos: datos.map(aVenta), total };
  }

  /** Contratos firmados e intereses cobrados a los que les falta documento */
  @Get('sin-documento')
  @Permiso('facturas.ver')
  sinDocumento(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() { desde }: SinDocumentoDto,
  ): Promise<SinDocumento> {
    return this.credito.sinDocumento(usuario, desde);
  }

  @Get(':id')
  @Permiso('facturas.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<VentaRespuesta> {
    return aVenta(await this.ventas.obtener(usuario, id));
  }

  /** Vende de contado y emite la Factura */
  @Post()
  @Permiso('facturas.crear')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearVentaDto,
  ): Promise<VentaRespuesta> {
    return aVenta(await this.ventas.crear(usuario, dto));
  }
}
