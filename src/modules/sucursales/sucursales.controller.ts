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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  TAMANO_MAXIMO_FOTO,
  type ArchivoSubido,
} from '../../common/archivos.js';
import {
  Permiso,
  Publico,
  SoloSesion,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import {
  aSucursal,
  aSucursalPublica,
  CrearSucursalDto,
  EditarSucursalDto,
  FotoRespuesta,
  SucursalesPublicasDto,
  SucursalPublica,
  SucursalRespuesta,
} from './sucursales.dto.js';
import { SucursalesService } from './sucursales.service.js';

@ApiTags('sucursales')
@Controller('sucursales')
export class SucursalesController {
  constructor(private readonly sucursales: SucursalesService) {}

  /** El administrador ve todas, también las ocultas e inactivas. Los demás, la suya */
  @Get()
  @SoloSesion()
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
  ): Promise<SucursalRespuesta[]> {
    return (await this.sucursales.listar(usuario)).map(aSucursal);
  }

  /** Sin sesión: las activas y visibles en la web */
  @Get('publicas')
  @Publico()
  async publicas(
    @Query() filtro: SucursalesPublicasDto,
  ): Promise<SucursalPublica[]> {
    return (await this.sucursales.publicas(filtro.empresaId)).map(
      aSucursalPublica,
    );
  }

  @Post()
  @Permiso('sucursales.editar')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearSucursalDto,
  ): Promise<SucursalRespuesta> {
    return aSucursal(await this.sucursales.crear(usuario, dto));
  }

  @Patch(':id')
  @Permiso('sucursales.editar')
  async editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarSucursalDto,
  ): Promise<SucursalRespuesta> {
    return aSucursal(await this.sucursales.editar(usuario, id, dto));
  }

  /** Borra una sucursal sin datos. Si tiene, responde 409: ocúltala o desactívala */
  @Delete(':id')
  @HttpCode(204)
  @Permiso('sucursales.editar')
  eliminar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.sucursales.eliminar(usuario, id);
  }

  /** Sube o cambia la foto: JPG, PNG o WebP de hasta 5 MB, en el campo "foto" */
  @Post(':id/foto')
  @HttpCode(200)
  @Permiso('sucursales.editar')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { foto: { type: 'string', format: 'binary' } },
      required: ['foto'],
    },
  })
  @UseInterceptors(
    FileInterceptor('foto', {
      limits: { fileSize: TAMANO_MAXIMO_FOTO, files: 1 },
    }),
  )
  async foto(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<FotoRespuesta> {
    return { fotoUrl: await this.sucursales.guardarFoto(usuario, id, archivo) };
  }
}
