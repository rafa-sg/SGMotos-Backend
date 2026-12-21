import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, Matches, Min } from 'class-validator';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MENSAJE = { message: '$property debe ser una fecha AAAA-MM-DD' };

class RangoDto {
  /**
   * Primer día, incluido. Fecha de El Salvador
   * @example "2026-12-01"
   */
  @Matches(FECHA, MENSAJE)
  @IsISO8601({ strict: true }, MENSAJE)
  desde: string;

  /**
   * Último día, incluido
   * @example "2026-12-31"
   */
  @Matches(FECHA, MENSAJE)
  @IsISO8601({ strict: true }, MENSAJE)
  hasta: string;
}

export class FiltroReporteDto extends RangoDto {
  /** Sin ella salen todas las sucursales que puede ver el usuario */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sucursalId?: number;
}

export class FiltroVencidasDto extends PartialType(FiltroReporteDto) {}

export class TotalesVentas {
  cantidad: number;
  precio: string;
  prima: string;
  /** Gastos administrativos. Ya están incluidos en el capital */
  gastos: string;
  /** Monto financiado */
  capital: string;
  /** Intereses pactados en las cuotas, aunque no se hayan cobrado */
  interes: string;
}

export class VentasPorSucursal extends TotalesVentas {
  sucursalId: number;
  sucursal: string;
}

export class VentaDetalle {
  contratoId: number;
  numeroContrato: number;
  fechaFirma: string;
  sucursal: string;
  vendedor: string;
  cliente: string;
  moto: string;
  plazoMeses: number;
  precio: string;
  prima: string;
  gastos: string;
  capital: string;
  interes: string;
}

export class ReporteVentas {
  total: TotalesVentas;
  /** Solo las sucursales con datos */
  porSucursal: VentasPorSucursal[];
  detalle: VentaDetalle[];
}

export class TotalesCobros {
  cantidad: number;
  capital: string;
  interes: string;
  mora: string;
  /** Capital + interés + mora */
  total: string;
}

export class CobrosPorSucursal extends TotalesCobros {
  sucursalId: number;
  sucursal: string;
}

export class CobroDetalle {
  pagoId: number;
  fecha: Date;
  contratoId: number;
  numeroContrato: number;
  sucursal: string;
  cajero: string;
  cliente: string;
  capital: string;
  interes: string;
  mora: string;
  total: string;
}

export class ReporteCobros {
  total: TotalesCobros;
  /** Solo las sucursales con datos */
  porSucursal: CobrosPorSucursal[];
  detalle: CobroDetalle[];
}

/** Lo que falta pagar de las cuotas, no su monto original */
export class TotalesVencidas extends TotalesCobros {}

export class VencidasPorSucursal extends TotalesVencidas {
  sucursalId: number;
  sucursal: string;
}

export class VencidaDetalle {
  contratoId: number;
  numeroContrato: number;
  sucursal: string;
  cliente: string;
  celular: string | null;
  cuota: number;
  fechaVencimiento: string;
  diasVencida: number;
  capital: string;
  interes: string;
  mora: string;
  total: string;
}

export class ReporteVencidas {
  total: TotalesVencidas;
  /** Solo las sucursales con datos */
  porSucursal: VencidasPorSucursal[];
  detalle: VencidaDetalle[];
}

export class PorVencerDetalle {
  contratoId: number;
  numeroContrato: number;
  sucursal: string;
  cliente: string;
  celular: string | null;
  cuota: number;
  fechaVencimiento: string;
  /** 0 si vence hoy */
  diasParaVencer: number;
  capital: string;
  interes: string;
  /** Siempre 0: todavía no vence */
  mora: string;
  total: string;
}

export class ReportePorVencer {
  total: TotalesVencidas;
  /** Solo las sucursales con datos */
  porSucursal: VencidasPorSucursal[];
  detalle: PorVencerDetalle[];
}
