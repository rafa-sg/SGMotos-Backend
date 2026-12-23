import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { EsDinero, Recortar } from '../../common/validacion.js';
import {
  MomentoIvaInteres,
  TratamientoMora,
} from '../../generated/prisma/client.js';

/** null borra el dato o deja la decisión pendiente. */
export class EditarConfigFiscalDto {
  /** 9 o 14 dígitos, con o sin guiones */
  @IsOptional()
  @Matches(/^(\d{8}-?\d|\d{4}-?\d{6}-?\d{3}-?\d)$/, {
    message: 'nit lleva 9 o 14 dígitos',
  })
  nit?: string | null;

  @IsOptional()
  @Matches(/^\d{1,7}(-?\d)$/, { message: 'nrc lleva de 2 a 8 dígitos' })
  nrc?: string | null;

  /** Nombre legal, como está en la tarjeta del NRC. Sale como emisor */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(250)
  razonSocial?: string | null;

  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  nombreComercial?: string | null;

  /** CAT-019; 45401 es venta de motocicletas */
  @IsOptional()
  @IsString()
  codActividad?: string | null;

  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(8)
  @MaxLength(30)
  telefono?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(100)
  correo?: string | null;

  /** Desde este monto se exige identificar al cliente */
  @IsOptional()
  @EsDinero()
  montoIdentificacion?: string;

  @IsOptional()
  @IsBoolean()
  preciosIncluyenIva?: boolean | null;

  /** true: el IVA va dentro de los gastos. false: se suma y se cobra al firmar */
  @IsOptional()
  @IsBoolean()
  gastosIncluyenIva?: boolean | null;

  @IsOptional()
  @IsEnum(MomentoIvaInteres)
  momentoIvaInteres?: MomentoIvaInteres | null;

  @IsOptional()
  @IsBoolean()
  tasasIncluyenIva?: boolean | null;

  @IsOptional()
  @IsEnum(TratamientoMora)
  tratamientoMora?: TratamientoMora | null;
}

export class ConfigFiscalRespuesta {
  nit: string | null;
  nrc: string | null;
  razonSocial: string | null;
  nombreComercial: string | null;
  codActividad: string | null;
  telefono: string | null;
  correo: string | null;
  montoIdentificacion: string;
  preciosIncluyenIva: boolean | null;
  gastosIncluyenIva: boolean | null;
  momentoIvaInteres: MomentoIvaInteres | null;
  tasasIncluyenIva: boolean | null;
  tratamientoMora: TratamientoMora | null;
}

export class SucursalFiscalDto {
  /** Código que asignó Hacienda, como S001 o M001 */
  @Matches(/^[MSBP]\d{3}$/, { message: 'codigoMh es como S001 o M001' })
  codigoMh: string;

  /** CAT-009 */
  @IsString()
  tipoEstablecimiento: string;

  /** CAT-012, CAT-013 y CAT-008 */
  @IsString()
  codDepartamento: string;

  @IsString()
  codMunicipio: string;

  @IsString()
  codDistrito: string;

  /**
   * Último número de control usado este año en otro sistema. El siguiente
   * documento sigue desde ahí. No puede bajar.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999_999_999_999_999)
  ultimoNumero?: number;
}

export class CrearPuntoVentaDto {
  @IsInt()
  @Min(1)
  sucursalId: number;

  /** Código que asignó Hacienda, como P001 */
  @Matches(/^P\d{3}$/, { message: 'codigoMh es como P001' })
  codigoMh: string;

  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombre: string;
}

/** El código no se cambia: ya puede ir en documentos. Se desactiva la caja */
export class EditarPuntoVentaDto {
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombre?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class PuntoVentaRespuesta {
  id: number;
  sucursalId: number;
  codigoMh: string;
  nombre: string;
  activo: boolean;
}

export class CodigoCatalogo {
  codigo: string;
  valor: string;
  /** El departamento, en municipios y distritos */
  grupo: string;
}

export class SucursalFiscalRespuesta {
  id: number;
  nombre: string;
  codigoMh: string | null;
  tipoEstablecimiento: string | null;
  codDepartamento: string | null;
  codMunicipio: string | null;
  codDistrito: string | null;
}

export class SucursalFiscalActual extends SucursalFiscalRespuesta {
  direccion: string | null;
  /** Último número de control usado este año. null si no se ha usado ninguno */
  ultimoNumero: number | null;
}
