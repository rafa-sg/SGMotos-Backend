import {
  Body,
  Controller,
  Delete,
  Get,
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
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import {
  ArticuloCatalogo,
  FiltroCatalogoDto,
  MotoCatalogo,
} from './catalogo.dto.js';
import { CatalogoService } from './catalogo.service.js';
import { MarcaCatalogo } from './marcas.dto.js';
import {
  EditarModeloDto,
  ModeloRespuesta,
  QuitarFotoDto,
} from './modelos.dto.js';

@ApiTags('modelos')
@Controller('modelos')
export class ModelosController {
  constructor(private readonly catalogo: CatalogoService) {}

  /** Todos los modelos, con las unidades disponibles en las sucursales que ves */
  @Get()
  @Permiso('motos.ver')
  listar(@UsuarioActual() usuario: UsuarioSesion): Promise<ModeloRespuesta[]> {
    return this.catalogo.modelos(usuario);
  }

  @Get(':id')
  @Permiso('motos.ver')
  obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ModeloRespuesta> {
    return this.catalogo.modelo(usuario, id);
  }

  @Patch(':id')
  @Permiso('motos.editar')
  editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarModeloDto,
  ): Promise<ModeloRespuesta> {
    return this.catalogo.editar(usuario, id, dto);
  }

  /** Agrega una foto al final: JPG, PNG o WebP de hasta 5 MB, en el campo "foto" */
  @Post(':id/fotos')
  @Permiso('motos.editar')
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
  agregarFoto(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<ModeloRespuesta> {
    return this.catalogo.agregarFoto(usuario, id, archivo);
  }

  @Delete(':id/fotos')
  @Permiso('motos.editar')
  quitarFoto(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Query() { ruta }: QuitarFotoDto,
  ): Promise<ModeloRespuesta> {
    return this.catalogo.quitarFoto(usuario, id, ruta);
  }
}

@ApiTags('catalogo')
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogo: CatalogoService) {}

  /** Sin sesión: modelos visibles en la web con sus existencias */
  @Get('motos')
  @Publico()
  motos(@Query() filtro: FiltroCatalogoDto): Promise<MotoCatalogo[]> {
    return this.catalogo.motosPublicas(filtro.empresaId);
  }

  /** Sin sesión: todas las marcas de motos registradas */
  @Get('marcas')
  @Publico()
  marcas(@Query() filtro: FiltroCatalogoDto): Promise<MarcaCatalogo[]> {
    return this.catalogo.marcasPublicas(filtro.empresaId);
  }

  /** Sin sesión: artículos activos, uno por categoría, nombre y marca */
  @Get('articulos')
  @Publico()
  articulos(@Query() filtro: FiltroCatalogoDto): Promise<ArticuloCatalogo[]> {
    return this.catalogo.articulosPublicos(filtro.empresaId);
  }
}
