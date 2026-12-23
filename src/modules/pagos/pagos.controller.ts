import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AnularDto } from '../../common/anulacion.dto.js';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { EmitirDto } from '../dte/emitir.dto.js';
import {
  aPago,
  CalcularPagoDto,
  DesglosePago,
  PagoRespuesta,
  RegistrarPagoDto,
} from './pagos.dto.js';
import { PagosService } from './pagos.service.js';

@ApiTags('pagos')
@Controller()
export class PagosController {
  constructor(private readonly pagos: PagosService) {}

  /** Desglose de un pago antes de cobrarlo. No guarda nada */
  @Post('contratos/:id/pagos/calcular')
  @HttpCode(200)
  @Permiso('pagos.registrar')
  calcular(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CalcularPagoDto,
  ): Promise<DesglosePago> {
    return this.pagos.calcular(usuario, id, dto.monto);
  }

  /** Cobra y reparte el pago desde la cuota más antigua */
  @Post('contratos/:id/pagos')
  @Permiso('pagos.registrar')
  async registrar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RegistrarPagoDto,
  ): Promise<PagoRespuesta> {
    return aPago(await this.pagos.registrar(usuario, id, dto));
  }

  /** Historial de pagos de un contrato */
  @Get('contratos/:id/pagos')
  @Permiso('pagos.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<PagoRespuesta[]> {
    return (await this.pagos.listar(usuario, id)).map(aPago);
  }

  /** Un pago, para mostrar o reimprimir el recibo */
  @Get('pagos/:id')
  @Permiso('pagos.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<PagoRespuesta> {
    return aPago(await this.pagos.obtener(usuario, id));
  }

  /** Factura el interés y la mora de un pago que no tengan documento vigente */
  @Post('pagos/:id/documentos')
  @HttpCode(200)
  @Permiso('facturas.crear')
  async facturar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EmitirDto,
  ): Promise<PagoRespuesta> {
    await this.pagos.facturar(usuario, id, dto);
    return aPago(await this.pagos.obtener(usuario, id));
  }

  /**
   * Anula el último pago vigente de un contrato y corrige su saldo. Sus
   * documentos se invalidan antes
   */
  @Post('pagos/:id/anular')
  @HttpCode(200)
  @Permiso('pagos.anular')
  async anular(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AnularDto,
  ): Promise<PagoRespuesta> {
    return aPago(await this.pagos.anular(usuario, id, dto.motivo));
  }
}
