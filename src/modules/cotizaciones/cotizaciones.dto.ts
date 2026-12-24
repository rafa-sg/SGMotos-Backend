import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { EsDinero, EsPorcentaje, Recortar } from '../../common/validacion.js';
import { MetodoInteres, type Prisma } from '../../generated/prisma/client.js';
import {
  aCliente,
  ClienteRespuesta,
  DatosClienteDto,
} from '../clientes/clientes.dto.js';
import { aMoto, incluirEnMoto, MotoRespuesta } from '../motos/motos.dto.js';

export class CalcularDto {
  @IsInt()
  @Min(1)
  motoId: number;

  @EsDinero()
  prima: string;

  /** Si es true, no se cobran los gastos administrativos */
  @IsOptional()
  @IsBoolean()
  sinGastos?: boolean;

  /**
   * Porcentaje mensual negociado, sin IVA. Reemplaza el del plan, salvo en los
   * planes con tasa 0
   */
  @IsOptional()
  @EsPorcentaje()
  tasa?: string;

  /** Gastos negociados. Reemplazan los del plan. Con sinGastos no se usan */
  @IsOptional()
  @EsDinero()
  gastosAdministrativos?: string;
}

export class CrearCotizacionDto extends CalcularDto {
  @IsInt()
  @Min(1)
  @Max(120)
  plazoMeses: number;

  /** Cliente ya registrado. Se envía clienteId o cliente, no ambos */
  @IsOptional()
  @IsInt()
  @Min(1)
  clienteId?: number;

  /** Cliente nuevo */
  @IsOptional()
  @ValidateNested()
  @Type(() => DatosClienteDto)
  cliente?: DatosClienteDto;
}

export class FirmarDto {
  /**
   * Vencimiento de la primera cuota. Si se omite, es un mes después de hoy
   * @example "2027-01-15"
   */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'fechaPrimeraCuota debe tener el formato AAAA-MM-DD',
  })
  fechaPrimeraCuota?: string;

  /** Caja que factura la venta. Sin ella, el contrato queda sin documento */
  @IsOptional()
  @IsInt()
  @Min(1)
  puntoVentaId?: number;

  /** 01 Factura, 03 crédito fiscal. Por defecto, 01 */
  @IsOptional()
  @IsIn(['01', '03'])
  tipoDocumento?: '01' | '03';

  /** Se guarda en la moto solo si todavía no tiene color */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  color?: string;
}

export class OpcionCuota {
  plazoMeses: number;
  planId: number;
  plan: string;
  tasa: string;
  gastosAdministrativos: string;
  /** Prima menos gastos. Puede ser negativa */
  primaNeta: string;
  montoFinanciado: string;
  cuota: string;
  totalIntereses: string;
  /** Suma de todas las cuotas, sin la prima */
  totalCuotas: string;
  primaMinima: string;
  /** Si es false, la prima no alcanza para este plazo y no se podrá guardar */
  cumplePrimaMinima: boolean;
}

export class CalculoRespuesta {
  precio: string;
  prima: string;
  metodoInteres: MetodoInteres;
  /** Ya está sumado en los intereses y las cuotas */
  ivaPorcentaje: string;
  opciones: OpcionCuota[];
}

export class CotizacionRespuesta {
  id: number;
  fecha: Date;
  sucursalId: number;
  vendedor: string;
  cliente: ClienteRespuesta;
  moto: MotoRespuesta;
  precio: string;
  prima: string;
  gastosAdministrativos: string;
  montoFinanciado: string;
  plazoMeses: number;
  /** Porcentaje mensual, sin IVA */
  tasa: string;
  metodoInteres: MetodoInteres;
  /** Ya está sumado en los intereses y la cuota */
  ivaPorcentaje: string;
  cuota: string;
  totalIntereses: string;
  /** Contrato firmado a partir de esta cotización */
  contratoId: number | null;
}

export class ListaCotizaciones {
  datos: CotizacionRespuesta[];
  total: number;
}

export const incluirEnCotizacion = {
  cliente: true,
  moto: { include: incluirEnMoto },
  usuario: { select: { nombre: true } },
  contrato: { select: { id: true } },
} satisfies Prisma.CotizacionInclude;

export const aCotizacion = (
  c: Prisma.CotizacionGetPayload<{ include: typeof incluirEnCotizacion }>,
): CotizacionRespuesta => ({
  id: c.id,
  fecha: c.creadoEn,
  sucursalId: c.sucursalId,
  vendedor: c.usuario.nombre,
  cliente: aCliente(c.cliente),
  moto: aMoto(c.moto),
  precio: aTexto(c.precio),
  prima: aTexto(c.prima),
  gastosAdministrativos: aTexto(c.gastosAdministrativos),
  montoFinanciado: aTexto(c.montoFinanciado),
  plazoMeses: c.plazoMeses,
  tasa: c.tasa.toString(),
  metodoInteres: c.metodoInteres,
  ivaPorcentaje: c.ivaPorcentaje.toString(),
  cuota: aTexto(c.cuota),
  totalIntereses: aTexto(c.totalIntereses),
  contratoId: c.contrato?.id ?? null,
});
