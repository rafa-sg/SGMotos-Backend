import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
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
import { aTexto } from '../../common/dinero.js';
import { EsDinero, PaginaDto, Recortar } from '../../common/validacion.js';
import { EstadoMoto, type Prisma } from '../../generated/prisma/client.js';

export class BuscarMotosDto extends PaginaDto {
  @IsOptional()
  @IsEnum(EstadoMoto)
  estado?: EstadoMoto;

  /** Solo la usa quien ve todas las sucursales */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sucursalId?: number;

  /** Marca exacta, sin distinguir mayúsculas */
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(50)
  marca?: string;

  /** Modelo exacto, sin distinguir mayúsculas */
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(80)
  modelo?: string;
}

/** Sin espacios y en mayúsculas, para que "abc 1" y "ABC1" sean el mismo. */
const NormalizarSerie = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\s/g, '').toUpperCase() : value,
  );

const SERIE = /^[A-Z0-9-]{4,50}$/;

export class DatosMotoDto {
  @NormalizarSerie()
  @Matches(SERIE, { message: 'chasis solo lleva letras, números y guiones' })
  chasis: string;

  @NormalizarSerie()
  @Matches(SERIE, { message: 'motor solo lleva letras, números y guiones' })
  motor: string;

  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  marca: string;

  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  modelo: string;

  @IsInt()
  @Min(1950)
  @Max(2100)
  anio: number;

  @EsDinero()
  precio: string;

  /** Obligatorio para facturarla */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  color?: string | null;
}

export class CrearMotoDto extends DatosMotoDto {
  /** Solo la envía quien ve todas las sucursales */
  @IsOptional()
  @IsInt()
  @Min(1)
  sucursalId?: number;
}

export class EditarMotoDto extends PartialType(DatosMotoDto, {
  skipNullProperties: false,
}) {}

export class MotoRespuesta {
  id: number;
  sucursalId: number;
  modeloId: number;
  chasis: string;
  motor: string;
  marca: string;
  modelo: string;
  anio: number;
  color: string | null;
  precio: string;
  estado: EstadoMoto;
}

export class ListaMotos {
  datos: MotoRespuesta[];
  total: number;
}

export const incluirEnMoto = { modelo: true } satisfies Prisma.MotoInclude;

export const aMoto = (
  m: Prisma.MotoGetPayload<{ include: typeof incluirEnMoto }>,
): MotoRespuesta => ({
  id: m.id,
  sucursalId: m.sucursalId,
  modeloId: m.modeloId,
  chasis: m.chasis,
  motor: m.motor,
  marca: m.modelo.marca,
  modelo: m.modelo.nombre,
  anio: m.anio,
  color: m.color,
  precio: aTexto(m.precio),
  estado: m.estado,
});
