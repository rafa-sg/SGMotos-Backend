import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { aContrato, ContratoRespuesta } from '../contratos/contratos.dto.js';
import { ContratosService } from '../contratos/contratos.service.js';
import {
  aCotizacion,
  CalculoRespuesta,
  CalcularDto,
  CotizacionRespuesta,
  CrearCotizacionDto,
  FirmarDto,
  ListaCotizaciones,
} from './cotizaciones.dto.js';
import { CotizacionesService } from './cotizaciones.service.js';

@ApiTags('cotizaciones')
@Controller('cotizaciones')
export class CotizacionesController {
  constructor(
    private readonly cotizaciones: CotizacionesService,
    private readonly contratos: ContratosService,
  ) {}

  /** Devuelve juntas las cuotas de todos los plazos, sin guardar nada */
  @Post('calcular')
  @HttpCode(200)
  @Permiso('cotizaciones.crear')
  calcular(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CalcularDto,
  ): Promise<CalculoRespuesta> {
    return this.cotizaciones.calcular(usuario, dto);
  }

  /** Guarda una cotización con un cliente existente o nuevo */
  @Post()
  @Permiso('cotizaciones.crear')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearCotizacionDto,
  ): Promise<CotizacionRespuesta> {
    return aCotizacion(await this.cotizaciones.crear(usuario, dto));
  }

  /** Busca por nombre, DUI o celular del cliente */
  @Get()
  @Permiso('cotizaciones.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: PaginaDto,
  ): Promise<ListaCotizaciones> {
    const { datos, total } = await this.cotizaciones.listar(usuario, filtros);
    return { datos: datos.map(aCotizacion), total };
  }

  @Get(':id')
  @Permiso('cotizaciones.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<CotizacionRespuesta> {
    return aCotizacion(await this.cotizaciones.obtener(usuario, id));
  }

  /** Elimina una cotización que no tenga contrato */
  @Delete(':id')
  @HttpCode(204)
  @Permiso('cotizaciones.eliminar')
  eliminar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.cotizaciones.eliminar(usuario, id);
  }

  /** Convierte la cotización en contrato firmado y genera sus cuotas */
  @Post(':id/firmar')
  @Permiso('contratos.firmar')
  async firmar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: FirmarDto,
  ): Promise<ContratoRespuesta> {
    const contratoId = await this.contratos.firmar(
      usuario,
      id,
      dto.fechaPrimeraCuota,
    );
    return aContrato(await this.contratos.obtener(usuario, contratoId));
  }
}
