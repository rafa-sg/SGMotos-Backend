import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { Recortar } from '../../common/validacion.js';
import type { EstadoFactura, Prisma } from '../../generated/prisma/client.js';

export const TIPOS_DTE = ['01', '03'] as const;
export type TipoDte = (typeof TIPOS_DTE)[number];

/** Lo que falta del receptor y no está en la ficha del cliente */
export class ReceptorDto {
  @IsOptional()
  @Recortar()
  @IsEmail()
  @MaxLength(150)
  correo?: string;

  /** Obligatorio en el crédito fiscal (03) */
  @IsOptional()
  @Recortar()
  @Matches(/^\d{1,8}-?\d$/, { message: 'nrc no es válido' })
  nrc?: string;

  /** Actividad económica. Obligatoria en el crédito fiscal (03) */
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(150)
  actividad?: string;
}

export class CrearFacturaDto {
  /** "01" factura, "03" comprobante de crédito fiscal */
  @IsIn(TIPOS_DTE)
  tipo: TipoDte;

  /** La venta que se factura. Se envía contratoId o pagoId, no ambos */
  @IsOptional()
  @IsInt()
  @Min(1)
  contratoId?: number;

  /** El cobro que se factura */
  @IsOptional()
  @IsInt()
  @Min(1)
  pagoId?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => ReceptorDto)
  receptor?: ReceptorDto;
}

export class LineaFactura {
  descripcion: string;
  cantidad: number;
  precioUnitario: string;
  monto: string;
}

export class FacturaResumen {
  id: number;
  /** Vacío hasta que se emite */
  numeroControl: string | null;
  codigoGeneracion: string;
  tipo: string;
  fecha: Date;
  cliente: string;
  total: string;
  estado: EstadoFactura;
  contratoId: number | null;
  pagoId: number | null;
}

export class FacturaRespuesta extends FacturaResumen {
  sucursalId: number;
  receptor: {
    nombre: string;
    documento: string | null;
    nrc: string | null;
    actividad: string | null;
    correo: string | null;
    telefono: string | null;
    direccion: string | null;
  };
  lineas: LineaFactura[];
  emitidaEn: Date | null;
  selloRecepcion: string | null;
  creadoPor: string;
}

export class ListaFacturas {
  datos: FacturaResumen[];
  total: number;
}

export const incluirEnFactura = {
  creadoPor: { select: { nombre: true } },
} satisfies Prisma.FacturaInclude;

type FacturaCompleta = Prisma.FacturaGetPayload<{
  include: typeof incluirEnFactura;
}>;

export const aFacturaResumen = (f: FacturaCompleta): FacturaResumen => ({
  id: f.id,
  numeroControl: f.numeroControl,
  codigoGeneracion: f.codigoGeneracion,
  tipo: f.tipo,
  fecha: f.creadoEn,
  cliente: f.receptorNombre,
  total: aTexto(f.total),
  estado: f.estado,
  contratoId: f.contratoId,
  pagoId: f.pagoId,
});

export const aFactura = (f: FacturaCompleta): FacturaRespuesta => ({
  ...aFacturaResumen(f),
  sucursalId: f.sucursalId,
  receptor: {
    nombre: f.receptorNombre,
    documento: f.receptorDocumento,
    nrc: f.receptorNrc,
    actividad: f.receptorActividad,
    correo: f.receptorCorreo,
    telefono: f.receptorTelefono,
    direccion: f.receptorDireccion,
  },
  lineas: f.lineas as unknown as LineaFactura[],
  emitidaEn: f.emitidaEn,
  selloRecepcion: f.selloRecepcion,
  creadoPor: f.creadoPor.nombre,
});
