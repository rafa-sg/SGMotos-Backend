import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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
