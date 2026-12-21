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
  ReportePorVencer,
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

  /** Cuotas sin pagar que vencen de hoy en adelante. Sin fechas, los próximos 30 días */
  @Get('cuotas-por-vencer')
  @Permiso('reportes.ver')
  cuotasPorVencer(
    @UsuarioActual() usuario: UsuarioSesion,
    @Query() filtro: FiltroVencidasDto,
  ): Promise<ReportePorVencer> {
    return this.reportes.cuotasPorVencer(usuario, filtro);
  }
}
