import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginaDto, Recortar } from '../../common/validacion.js';
import type { Cliente } from '../../generated/prisma/client.js';

const TELEFONO = /^[\d+()\s-]{8,20}$/;

export const ESTADOS_PAGO = [
  'EN_MORA',
  'POR_VENCER',
  'AL_DIA',
  'SIN_CONTRATO',
] as const;
export type EstadoPago = (typeof ESTADOS_PAGO)[number];

export class BuscarClientesDto extends PaginaDto {
  /**
   * EN_MORA: alguna cuota vencida sin pagar. POR_VENCER: ninguna vencida y una
   * que vence en los próximos `dias`. AL_DIA: el resto con contrato vigente.
   * SIN_CONTRATO: ningún contrato vigente.
   */
  @IsOptional()
  @IsIn(ESTADOS_PAGO)
  estadoPago?: EstadoPago;

  /** Ventana de POR_VENCER, contando hoy. Por defecto 7 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  dias?: number;
}

export class DatosClienteDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(250)
  nombre: string;

  /**
   * Opcional al cotizar, obligatorio para firmar
   * @example "00000000-0"
   */
  @IsOptional()
  @Recortar()
  @Matches(/^\d{8}-\d$/, { message: 'dui debe tener el formato 00000000-0' })
  dui?: string;

  /** @example "0000-000000-000-0" */
  @IsOptional()
  @Recortar()
  @Matches(/^\d{4}-\d{6}-\d{3}-\d$/, {
    message: 'nit debe tener el formato 0000-000000-000-0',
  })
  nit?: string;

  @IsOptional()
  @Recortar()
  @Matches(TELEFONO, { message: 'celular no es un teléfono válido' })
  celular?: string;

  @IsOptional()
  @Recortar()
  @Matches(TELEFONO, { message: 'telefonoFijo no es un teléfono válido' })
  telefonoFijo?: string;

  @IsOptional()
  @Recortar()
  @Matches(TELEFONO, { message: 'telefonoTrabajo no es un teléfono válido' })
  telefonoTrabajo?: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(250)
  direccionCasa?: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(250)
  direccionTrabajo?: string;
}

export class CrearClienteDto extends DatosClienteDto {
  /** Solo la envía quien ve todas las sucursales */
  @IsOptional()
  @IsInt()
  @Min(1)
  sucursalId?: number;
}

export class EditarClienteDto extends PartialType(DatosClienteDto, {
  // Así "nombre: null" se rechaza en vez de tratarse como omitido.
  skipNullProperties: false,
}) {}

export class ClienteRespuesta {
  id: number;
  sucursalId: number;
  nombre: string;
  dui: string | null;
  nit: string | null;
  celular: string | null;
  telefonoFijo: string | null;
  telefonoTrabajo: string | null;
  direccionCasa: string | null;
  direccionTrabajo: string | null;
}

export class ResumenPago {
  estadoPago: EstadoPago;
  /** Contratos firmados que no han terminado */
  contratosActivos: number;
  /** Lo necesario para cancelar todo hoy */
  saldo: string;
  /** Cuotas que vencen hoy o antes, con su mora */
  exigibleHoy: string;
  diasAtraso: number;
  /** La siguiente cuota impaga que vence hoy o después */
  proximaCuota: { fechaVencimiento: string; totalPendiente: string } | null;
}

export class ClienteConResumen extends ClienteRespuesta {
  resumen: ResumenPago;
}

export class ListaClientes {
  datos: ClienteConResumen[];
  total: number;
}

export const aCliente = (c: Cliente): ClienteRespuesta => ({
  id: c.id,
  sucursalId: c.sucursalId,
  nombre: c.nombre,
  dui: c.dui,
  nit: c.nit,
  celular: c.celular,
  telefonoFijo: c.telefonoFijo,
  telefonoTrabajo: c.telefonoTrabajo,
  direccionCasa: c.direccionCasa,
  direccionTrabajo: c.direccionTrabajo,
});
