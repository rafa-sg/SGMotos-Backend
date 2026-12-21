import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Recortar } from '../../common/validacion.js';
import type { Sucursal } from '../../generated/prisma/client.js';

const TELEFONO = /^[\d+()\s-]{8,20}$/;

export class CrearSucursalDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  nombre: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(250)
  direccion?: string;

  @IsOptional()
  @Recortar()
  @Matches(TELEFONO, { message: 'telefono no es un teléfono válido' })
  telefono?: string;

  @IsOptional()
  @Recortar()
  @Matches(TELEFONO, { message: 'whatsapp no es un teléfono válido' })
  whatsapp?: string;

  /** @example "Chalatenango" */
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(50)
  departamento?: string;

  @IsOptional()
  @Recortar()
  @IsEmail()
  @MaxLength(150)
  correo?: string;

  /** Latitud para el mapa */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 7 })
  @Min(-90)
  @Max(90)
  lat?: number;

  /** Longitud para el mapa */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 7 })
  @Min(-180)
  @Max(180)
  lon?: number;

  /** Puede tener varias líneas. @example "Lunes a viernes, 8:00 a 17:30" */
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(200)
  horario?: string;

  /** Enlace al mapa, con https */
  @IsOptional()
  @Recortar()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(500)
  mapaUrl?: string;

  /** Si es false, no sale en la página pública. Por defecto true */
  @IsOptional()
  @IsBoolean()
  visibleEnWeb?: boolean;
}

export class EditarSucursalDto extends PartialType(CrearSucursalDto, {
  skipNullProperties: false,
}) {
  /** Una sucursal inactiva no se usa para registrar nada nuevo */
  @IsOptional()
  @IsBoolean()
  activa?: boolean;
}

export class SucursalesPublicasDto {
  /** Por defecto, la de EMPRESA_WEB_ID */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  empresaId?: number;
}

export class SucursalPublica {
  id: number;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  whatsapp: string | null;
  departamento: string | null;
  correo: string | null;
  lat: number | null;
  lon: number | null;
  horario: string | null;
  mapaUrl: string | null;
  /** /archivos/... la sirve la API (anteponle su URL base); /img/... la sirve el frontend */
  fotoUrl: string | null;
}

export class SucursalRespuesta extends SucursalPublica {
  visibleEnWeb: boolean;
  activa: boolean;
}

export class FotoRespuesta {
  fotoUrl: string;
}

export const aSucursalPublica = (s: Sucursal): SucursalPublica => ({
  id: s.id,
  nombre: s.nombre,
  direccion: s.direccion,
  telefono: s.telefono,
  whatsapp: s.whatsapp,
  departamento: s.departamento,
  correo: s.correo,
  lat: s.lat === null ? null : s.lat.toNumber(),
  lon: s.lon === null ? null : s.lon.toNumber(),
  horario: s.horario,
  mapaUrl: s.mapaUrl,
  fotoUrl: s.fotoUrl,
});

export const aSucursal = (s: Sucursal): SucursalRespuesta => ({
  ...aSucursalPublica(s),
  visibleEnWeb: s.visibleEnWeb,
  activa: s.activa,
});
