import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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
  aCliente,
  ClienteRespuesta,
  CrearClienteDto,
  EditarClienteDto,
  ListaClientes,
} from './clientes.dto.js';
import { ClientesService } from './clientes.service.js';

@ApiTags('clientes')
@Controller('clientes')
export class ClientesController {
  constructor(private readonly clientes: ClientesService) {}

  /** Busca por nombre, DUI o celular */
  @Get()
  @Permiso('clientes.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: PaginaDto,
  ): Promise<ListaClientes> {
    const { datos, total } = await this.clientes.listar(usuario, filtros);
    return { datos: datos.map(aCliente), total };
  }

  @Get(':id')
  @Permiso('clientes.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ClienteRespuesta> {
    return aCliente(await this.clientes.obtener(usuario, id));
  }

  /** Registra un cliente. No admite DUI repetido */
  @Post()
  @Permiso('clientes.crear')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearClienteDto,
  ): Promise<ClienteRespuesta> {
    return aCliente(await this.clientes.registrar(usuario, dto));
  }

  /** Completa o corrige los datos de un cliente */
  @Patch(':id')
  @Permiso('clientes.editar')
  async editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarClienteDto,
  ): Promise<ClienteRespuesta> {
    return aCliente(await this.clientes.editar(usuario, id, dto));
  }
}
