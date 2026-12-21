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
import {
  aUsuario,
  BuscarUsuariosDto,
  CrearUsuarioDto,
  EditarUsuarioDto,
  ListaUsuarios,
  RolRespuesta,
  UsuarioDetalle,
} from './usuarios.dto.js';
import { UsuariosService } from './usuarios.service.js';

@ApiTags('usuarios')
@Controller()
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  /** Roles que se pueden asignar */
  @Get('roles')
  @Permiso('usuarios.administrar')
  roles(): Promise<RolRespuesta[]> {
    return this.usuarios.roles();
  }

  /** Busca por usuario o nombre */
  @Get('usuarios')
  @Permiso('usuarios.administrar')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarUsuariosDto,
  ): Promise<ListaUsuarios> {
    const { datos, total } = await this.usuarios.listar(usuario, filtros);
    return { datos: datos.map(aUsuario), total };
  }

  @Get('usuarios/:id')
  @Permiso('usuarios.administrar')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<UsuarioDetalle> {
    return aUsuario(await this.usuarios.obtener(usuario, id));
  }

  /** Crea un usuario. El nombre de usuario no se repite */
  @Post('usuarios')
  @Permiso('usuarios.administrar')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearUsuarioDto,
  ): Promise<UsuarioDetalle> {
    return aUsuario(await this.usuarios.crear(usuario, dto));
  }

  /** Cambia datos, rol, sucursal, estado o clave. Nadie se desactiva ni cambia su propio rol */
  @Patch('usuarios/:id')
  @Permiso('usuarios.administrar')
  async editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarUsuarioDto,
  ): Promise<UsuarioDetalle> {
    return aUsuario(await this.usuarios.editar(usuario, id, dto));
  }
}
