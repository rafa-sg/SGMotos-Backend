import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  Permiso,
  UsuarioActual,
  type UsuarioSesion,
} from '../../common/sesion.js';
import {
  FiltroReporteDto,
  FiltroVencidasDto,
  ReporteCobros,
  ReporteVencidas,
  ReporteVentas,
} from './reportes.dto.js';
import { ReportesService } from './reportes.service.js';

@ApiTags('reportes')
@Controller('reportes')
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  /** Contratos firmados entre dos fechas, sin los anulados. Máximo un año */
  @Get('ventas')
  @Permiso('reportes.ver')
  ventas(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtro: FiltroReporteDto,
  ): Promise<ReporteVentas> {
    return this.reportes.ventas(usuario, filtro);
  }

  /** Pagos de cuotas entre dos fechas, sin los anulados ni las primas. Máximo un año */
  @Get('cobros')
  @Permiso('reportes.ver')
  cobros(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtro: FiltroReporteDto,
  ): Promise<ReporteCobros> {
    return this.reportes.cobros(usuario, filtro);
  }

  /** Cuotas vencidas y sin pagar al día de hoy. Las fechas filtran el vencimiento */
  @Get('cuotas-vencidas')
  @Permiso('reportes.ver')
  cuotasVencidas(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtro: FiltroVencidasDto,
  ): Promise<ReporteVencidas> {
    return this.reportes.cuotasVencidas(usuario, filtro);
  }
}
