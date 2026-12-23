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
  AbrirContingenciaDto,
  aDteDetalle,
  aEventoDetalle,
  aEventoResumen,
  BorradorRetorno,
  BuscarEventosDto,
  CerrarContingenciaDto,
  DteDetalle,
  EmitirReemplazoDto,
  EventoDetalle,
  InvalidarDto,
  ListaEventos,
  RetornoDto,
} from './dte.dto.js';
import { DteService } from './dte.service.js';
import { EmisionService } from './emision.service.js';
import { EventosService } from './eventos.service.js';

@ApiTags('dte')
@Controller('dte')
export class EventosController {
  constructor(
    private readonly eventos: EventosService,
    private readonly dte: DteService,
    private readonly emision: EmisionService,
  ) {}

  @Get('eventos')
  @Permiso('facturas.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarEventosDto,
  ): Promise<ListaEventos> {
    const { datos, total } = await this.eventos.listar(usuario, filtros);
    return { datos: datos.map(aEventoResumen), total };
  }

  /** Incluye quién lo hizo y cada llamada a Hacienda */
  @Get('eventos/:id')
  @Permiso('facturas.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<EventoDetalle> {
    return aEventoDetalle(await this.eventos.obtener(usuario, id));
  }

  /** Archivo del evento: documento, firma y sello */
  @Get('eventos/:id/json')
  @Permiso('facturas.ver')
  async json(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    return archivo(
      await this.eventos.archivoJson(usuario, id),
      'application/json',
    );
  }

  /** Solo de invalidaciones */
  @Get('eventos/:id/pdf')
  @Permiso('facturas.ver')
  async pdf(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    return archivo(
      await this.eventos.archivoPdf(usuario, id),
      'application/pdf',
    );
  }

  /** Emite el documento corregido. Después se invalida el original */
  @Post(':id/reemplazo')
  @Permiso('facturas.invalidar')
  async reemplazo(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EmitirReemplazoDto,
  ): Promise<DteDetalle> {
    const nuevo = await this.emision.emitirReemplazo(
      usuario,
      id,
      dto.claveIdempotencia,
    );
    return aDteDetalle(await this.dte.obtener(usuario, nuevo));
  }

  /** Por error u otro motivo necesita antes un reemplazo con sello */
  @Post(':id/invalidacion')
  @Permiso('facturas.invalidar')
  async invalidar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: InvalidarDto,
  ): Promise<EventoDetalle> {
    const eventoId = await this.eventos.invalidar(usuario, id, dto);
    return aEventoDetalle(await this.eventos.obtener(usuario, eventoId));
  }

  /** Arma y valida el evento de retorno. No se envía ni se guarda */
  @Post(':id/retorno/borrador')
  @HttpCode(200)
  @Permiso('facturas.crear')
  retorno(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RetornoDto,
  ): Promise<BorradorRetorno> {
    return this.eventos.borradorRetorno(usuario, id, dto);
  }

  /** La caja empieza a emitir documentos transitorios, sin sello */
  @Post('contingencias')
  @Permiso('facturas.crear')
  async abrir(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: AbrirContingenciaDto,
  ): Promise<EventoDetalle> {
    const id = await this.eventos.abrirContingencia(usuario, dto);
    return aEventoDetalle(await this.eventos.obtener(usuario, id));
  }

  /** Informa la contingencia a Hacienda y envía lo emitido. 503 si no responde */
  @Post('contingencias/:id/cerrar')
  @Permiso('facturas.crear')
  async cerrar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CerrarContingenciaDto,
  ): Promise<EventoDetalle> {
    await this.eventos.cerrarContingencia(usuario, id, dto);
    return aEventoDetalle(await this.eventos.obtener(usuario, id));
  }

  /** Solo si no se emitió nada */
  @Delete('contingencias/:id')
  @HttpCode(204)
  @Permiso('facturas.crear')
  async descartar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    await this.eventos.descartarContingencia(usuario, id);
  }
}
