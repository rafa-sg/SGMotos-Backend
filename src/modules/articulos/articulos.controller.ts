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
  aArticulo,
  ArticuloRespuesta,
  BuscarArticulosDto,
  CambiarStockDto,
  CrearArticuloDto,
  EditarArticuloDto,
  ListaArticulos,
} from './articulos.dto.js';
import { ArticulosService } from './articulos.service.js';

@ApiTags('articulos')
@Controller('articulos')
export class ArticulosController {
  constructor(private readonly articulos: ArticulosService) {}

  /** Busca por nombre, marca o categoría */
  @Get()
  @Permiso('articulos.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarArticulosDto,
  ): Promise<ListaArticulos> {
    const { datos, total } = await this.articulos.listar(usuario, filtros);
    return { datos: datos.map(aArticulo), total };
  }

  /** Categorías en uso, en orden alfabético */
  @Get('categorias')
  @Permiso('articulos.ver')
  categorias(@UsuarioActual() usuario: UsuarioSesion): Promise<string[]> {
    return this.articulos.categorias(usuario);
  }

  @Get(':id')
  @Permiso('articulos.ver')
  async obtener(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ArticuloRespuesta> {
    return aArticulo(await this.articulos.obtener(usuario, id));
  }

  @Post()
  @Permiso('articulos.editar')
  async crear(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CrearArticuloDto,
  ): Promise<ArticuloRespuesta> {
    return aArticulo(await this.articulos.crear(usuario, dto));
  }

  @Patch(':id')
  @Permiso('articulos.editar')
  async editar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarArticuloDto,
  ): Promise<ArticuloRespuesta> {
    return aArticulo(await this.articulos.editar(usuario, id, dto));
  }

  /** Suma o resta unidades. 422 si el stock quedaría negativo */
  @Post(':id/stock')
  @HttpCode(200)
  @Permiso('articulos.editar')
  async stock(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CambiarStockDto,
  ): Promise<ArticuloRespuesta> {
    return aArticulo(await this.articulos.cambiarStock(usuario, id, dto));
  }

  @Delete(':id')
  @HttpCode(204)
  @Permiso('articulos.editar')
  eliminar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.articulos.eliminar(usuario, id);
  }
}
