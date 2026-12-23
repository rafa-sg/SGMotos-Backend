import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import {
  aMoto,
  BuscarMotosDto,
  CrearMotoDto,
  EditarMotoDto,
  ListaMotos,
  MotoRespuesta,
} from './motos.dto.js';
import { MotosService } from './motos.service.js';

@ApiTags('motos')
@Controller('motos')
export class MotosController {
  constructor(private readonly motos: MotosService) {}

  /** Busca por marca, modelo, chasis o motor */
  @Get()
  @Permiso('motos.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarMotosDto,
  ): Promise<ListaMotos> {
    const { datos, total } = await this.motos.listar(usuario, filtros);
    return { datos: datos.map(aMoto), total };
  }

  @Get(':id')
  @Permiso('motos.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<MotoRespuesta> {
    return aMoto(await this.motos.obtener(usuario, id));
  }

  /** Registra una moto. No admite chasis ni motor repetidos */
  @Post()
  @Permiso('motos.editar')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearMotoDto,
  ): Promise<MotoRespuesta> {
    return aMoto(await this.motos.crear(usuario, dto));
  }

  /** Edita una moto disponible. A una vendida solo se le agrega el color */
  @Patch(':id')
  @Permiso('motos.editar')
  async editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarMotoDto,
  ): Promise<MotoRespuesta> {
    return aMoto(await this.motos.editar(usuario, id, dto));
  }

  /** Borra una moto disponible que nunca se cotizó. Si tiene historia responde 409 */
  @Delete(':id')
  @HttpCode(204)
  @Permiso('motos.editar')
  eliminar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.motos.eliminar(usuario, id);
  }
}
