import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { Recortar } from '../../common/validacion.js';
import type { Prisma } from '../../generated/prisma/client.js';

export class CerrarMesDto {
  @IsInt()
  @Min(2000)
  @Max(2100)
  anio: number;

  /** 1 a 12 */
  @IsInt()
  @Min(1)
  @Max(12)
  mes: number;

  @IsInt()
  @Min(1)
  sucursalId: number;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(500)
  nota?: string;
}

export class BuscarCierresDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  anio?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sucursalId?: number;
}

export class CierreRespuesta {
  id: number;
  anio: number;
  mes: number;
  sucursalId: number;
  sucursal: string;
  /** Primas de los contratos firmados en el mes, sin anulados */
  primas: string;
  /** Gastos administrativos de esos contratos. Ya van dentro del capital financiado */
  gastos: string;
  cantidadVentas: number;
  /** Capital, interés y mora de los cobros del mes, sin anulados */
  capital: string;
  interes: string;
  mora: string;
  /** Capital + interés + mora de los cobros. No incluye las primas */
  total: string;
  cantidadCobros: number;
  cerradoPor: string;
  cerradoEn: Date;
  nota: string | null;
}

export const incluirEnCierre = {
  sucursal: { select: { nombre: true } },
  cerradoPor: { select: { nombre: true } },
} satisfies Prisma.CierreCajaInclude;

export const aCierre = (
  c: Prisma.CierreCajaGetPayload<{ include: typeof incluirEnCierre }>,
): CierreRespuesta => ({
  id: c.id,
  anio: c.anio,
  mes: c.mes,
  sucursalId: c.sucursalId,
  sucursal: c.sucursal.nombre,
  primas: aTexto(c.primas),
  gastos: aTexto(c.gastos),
  cantidadVentas: c.cantidadVentas,
  capital: aTexto(c.capital),
  interes: aTexto(c.interes),
  mora: aTexto(c.mora),
  total: aTexto(c.total),
  cantidadCobros: c.cantidadCobros,
  cerradoPor: c.cerradoPor.nombre,
  cerradoEn: c.cerradoEn,
  nota: c.nota,
});
