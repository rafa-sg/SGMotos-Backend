import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { archivo } from './archivo.js';
import {
  aDteDetalle,
  aDteResumen,
  BuscarDteDto,
  DteDetalle,
  EmitirNotaDto,
  EmitirRemisionDto,
  ListaDte,
  RegistrarEntregaDto,
} from './dte.dto.js';
import { DteService } from './dte.service.js';
import { EmisionService } from './emision.service.js';

@ApiTags('dte')
@Controller('dte')
export class DteController {
  constructor(
    private readonly dte: DteService,
    private readonly emision: EmisionService,
  ) {}

  /** Busca por cliente o número de control */
  @Get()
  @Permiso('facturas.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarDteDto,
  ): Promise<ListaDte> {
    const { datos, total } = await this.dte.listar(usuario, filtros);
    return { datos: datos.map(aDteResumen), total };
  }

  /** Incluye cada llamada a Hacienda y cada entrega */
  @Get(':id')
  @Permiso('facturas.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<DteDetalle> {
    return aDteDetalle(await this.dte.obtener(usuario, id));
  }

  /** Archivo DTE para el cliente: documento, firma y sello */
  @Get(':id/json')
  @Permiso('facturas.ver')
  async json(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    return archivo(await this.dte.archivoJson(usuario, id), 'application/json');
  }

  /** Representación gráfica con código QR */
  @Get(':id/pdf')
  @Permiso('facturas.ver')
  async pdf(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    return archivo(await this.dte.archivoPdf(usuario, id), 'application/pdf');
  }

  /** Solo para documentos rechazados o que se quedaron sin respuesta */
  @Post(':id/reintentar')
  @Permiso('facturas.crear')
  async reintentar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<DteDetalle> {
    await this.emision.reintentar(usuario, id);
    return aDteDetalle(await this.dte.obtener(usuario, id));
  }

  /** Nota de crédito o débito sobre un crédito fiscal. Los montos llevan IVA */
  @Post(':id/notas')
  @Permiso('facturas.crear')
  async nota(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EmitirNotaDto,
  ): Promise<DteDetalle> {
    const notaId = await this.emision.emitirNota(usuario, id, dto);
    return aDteDetalle(await this.dte.obtener(usuario, notaId));
  }

  /** Nota de remisión. No cambia el inventario */
  @Post('remisiones')
  @Permiso('facturas.crear')
  async remision(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: EmitirRemisionDto,
  ): Promise<DteDetalle> {
    const id = await this.emision.emitirRemision(usuario, dto);
    return aDteDetalle(await this.dte.obtener(usuario, id));
  }

  /** Registra que el documento se entregó al cliente */
  @Post(':id/entregas')
  @Permiso('facturas.crear')
  async entregar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RegistrarEntregaDto,
  ): Promise<DteDetalle> {
    return aDteDetalle(await this.dte.registrarEntrega(usuario, id, dto));
  }
}
