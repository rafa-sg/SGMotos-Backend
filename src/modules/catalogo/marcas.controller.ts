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
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import { DatosMarcaDto, MarcaRespuesta } from './marcas.dto.js';
import { MarcasService } from './marcas.service.js';

@ApiTags('marcas')
@Controller('marcas')
export class MarcasController {
  constructor(private readonly marcas: MarcasService) {}

  @Get()
  @Permiso('motos.ver')
  listar(@UsuarioActual() usuario: UsuarioSesion): Promise<MarcaRespuesta[]> {
    return this.marcas.listar(usuario);
  }

  @Post()
  @Permiso('motos.editar')
  crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: DatosMarcaDto,
  ): Promise<MarcaRespuesta> {
    return this.marcas.crear(usuario, dto.nombre);
  }

  /** Cambia el nombre también en los modelos de la marca */
  @Patch(':id')
  @Permiso('motos.editar')
  editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: DatosMarcaDto,
  ): Promise<MarcaRespuesta> {
    return this.marcas.editar(usuario, id, dto.nombre);
  }

  /** Elimina una marca sin motos ni fichas web, junto con sus modelos vacíos */
  @Delete(':id')
  @HttpCode(204)
  @Permiso('motos.editar')
  eliminar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.marcas.eliminar(usuario, id);
  }

  /** Reemplaza el logo: JPG, PNG o WebP de hasta 5 MB, en el campo "logo" */
  @Post(':id/logo')
  @Permiso('motos.editar')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { logo: { type: 'string', format: 'binary' } },
      required: ['logo'],
    },
  })
  @UseInterceptors(
    FileInterceptor('logo', {
      limits: { fileSize: TAMANO_MAXIMO_FOTO, files: 1 },
    }),
  )
  cambiarLogo(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<MarcaRespuesta> {
    return this.marcas.cambiarLogo(usuario, id, archivo);
  }
}
