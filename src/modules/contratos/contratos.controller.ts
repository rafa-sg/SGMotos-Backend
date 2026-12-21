import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AnularDto } from '../../common/anulacion.dto.js';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import {
  aContrato,
  BuscarContratosDto,
  ContratoRespuesta,
  ListaContratos,
} from './contratos.dto.js';
import { ContratosService } from './contratos.service.js';

@ApiTags('contratos')
@Controller('contratos')
export class ContratosController {
  constructor(private readonly contratos: ContratosService) {}

  /** Lista para elegir a quién cobrar. Busca por nombre, DUI o celular */
  @Get()
  @Permiso('contratos.ver')
  listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarContratosDto,
  ): Promise<ListaContratos> {
    return this.contratos.listar(usuario, filtros);
  }

  /** Contrato con sus cuotas, saldos y mora al día de hoy */
  @Get(':id')
  @Permiso('contratos.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ContratoRespuesta> {
    return aContrato(await this.contratos.obtener(usuario, id));
  }

  /** Anula un contrato firmado y deja la moto disponible. Conserva los pagos */
  @Post(':id/anular')
  @HttpCode(200)
  @Permiso('contratos.anular')
  async anular(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AnularDto,
  ): Promise<ContratoRespuesta> {
    await this.contratos.anular(usuario, id, dto.motivo);
    return aContrato(await this.contratos.obtener(usuario, id));
  }
}
