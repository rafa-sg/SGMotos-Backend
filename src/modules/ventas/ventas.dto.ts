import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { EsDinero, PaginaDto, Recortar } from '../../common/validacion.js';
import { ConceptoInteres, type Prisma } from '../../generated/prisma/client.js';

export class BuscarVentasDto extends PaginaDto {}

/** Una moto, o un electrodoméstico con su número de serie. */
export class LineaVentaDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  motoId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  articuloId?: number;

  /** Obligatorio con articuloId */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  serie?: string;

  /** En dólares. El precio sale del inventario */
  @IsOptional()
  @EsDinero()
  descuento?: string;
}

export class PagoVentaDto {
  /** CAT-017; 01 es billetes y monedas */
  @Matches(/^\d{2}$/, { message: 'codigo es de CAT-017, como "01"' })
  codigo: string;

  @EsDinero()
  monto: string;

  /** Número de cheque, transferencia o voucher */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  referencia?: string;
}

export class CrearVentaDto {
  /** Una por venta. Repetirla devuelve la misma venta, sin otra factura */
  @IsUUID()
  claveIdempotencia: string;

  /** Caja que emite */
  @IsInt()
  @Min(1)
  puntoVentaId: number;

  /** 01 Factura, 03 crédito fiscal. Por defecto, 01 */
  @IsOptional()
  @IsIn(['01', '03'])
  tipoDocumento?: '01' | '03';

  /** Obligatorio con crédito fiscal o desde el monto que exige identificación */
  @IsOptional()
  @IsInt()
  @Min(1)
  clienteId?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LineaVentaDto)
  lineas: LineaVentaDto[];

  /** Deben sumar el total */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => PagoVentaDto)
  pagos: PagoVentaDto[];
}

export class LineaVentaRespuesta {
  motoId: number | null;
  articuloId: number | null;
  descripcion: string;
  cantidad: number;
  precioUnitario: string;
  descuento: string;
  total: string;
}

export class VentaRespuesta {
  id: number;
  sucursalId: number;
  clienteId: number | null;
  total: string;
  creadoEn: Date;
  lineas: LineaVentaRespuesta[];
  /** Su factura o crédito fiscal: consúltala en /dte/:id */
  dteId: number | null;
}

export class SinDocumentoDto {
  /** Fecha de firma o de cobro, AAAA-MM-DD. Si se omite, muestra todo */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'desde lleva AAAA-MM-DD' })
  @IsDateString()
  desde?: string;
}

export class ContratoSinDocumento {
  contratoId: number;
  sucursalId: number;
  numero: number;
  cliente: string;
  fechaFirma: string;
  precio: string;
}

export class InteresSinDocumento {
  pagoId: number;
  sucursalId: number;
  numeroContrato: number;
  cuota: number;
  concepto: ConceptoInteres;
  monto: string;
  fechaVencimiento: string;
  fechaCobro: string;
}

export class SinDocumento {
  contratos: ContratoSinDocumento[];
  intereses: InteresSinDocumento[];
}

export class ListaVentas {
  datos: VentaRespuesta[];
  total: number;
}

export const incluirEnVenta = {
  lineas: { orderBy: { numero: 'asc' } },
  dtes: { where: { esVigente: true }, select: { id: true } },
} satisfies Prisma.VentaInclude;

export const aVenta = (
  v: Prisma.VentaGetPayload<{ include: typeof incluirEnVenta }>,
): VentaRespuesta => ({
  id: v.id,
  sucursalId: v.sucursalId,
  clienteId: v.clienteId,
  total: aTexto(v.total),
  creadoEn: v.creadoEn,
  lineas: v.lineas.map((l) => ({
    motoId: l.motoId,
    articuloId: l.articuloId,
    descripcion: l.descripcion,
    cantidad: l.cantidad,
    precioUnitario: aTexto(l.precioUnitario),
    descuento: aTexto(l.descuento),
    total: aTexto(l.total),
  })),
  dteId: v.dtes[0]?.id ?? null,
});
