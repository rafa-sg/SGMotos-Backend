import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import {
  aCierre,
  BuscarCierresDto,
  CerrarMesDto,
  CierreRespuesta,
} from './caja.dto.js';
import { CajaService } from './caja.service.js';

@ApiTags('caja')
@Controller('caja')
export class CajaController {
  constructor(private readonly caja: CajaService) {}

  /** Cierres hechos, del más reciente al más antiguo */
  @Get('cierres')
  @Permiso('reportes.ver')
  async listar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtros: BuscarCierresDto,
  ): Promise<CierreRespuesta[]> {
    return (await this.caja.listar(usuario, filtros)).map(aCierre);
  }

  /** Cierra un mes que ya terminó y guarda sus totales. 409 si ya estaba cerrado */
  @Post('cierres')
  @Permiso('caja.cerrar')
  async cerrar(
    @UsuarioActual() usuario: UsuarioSesion,
    @Body() dto: CerrarMesDto,
  ): Promise<CierreRespuesta> {
    return aCierre(await this.caja.cerrar(usuario, dto));
  }
}
