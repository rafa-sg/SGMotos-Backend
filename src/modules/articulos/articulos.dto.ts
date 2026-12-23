import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { EsDinero, PaginaDto, Recortar } from '../../common/validacion.js';
import type { Articulo } from '../../generated/prisma/client.js';

export class BuscarArticulosDto extends PaginaDto {
  /** Categoría exacta, sin distinguir mayúsculas */
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(50)
  categoria?: string;

  /** Solo la usa quien ve todas las sucursales */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sucursalId?: number;

  /** true: solo con stock; false: solo agotados */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  conStock?: boolean;
}

class DatosArticuloDto {
  @Recortar()
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  categoria: string;

  @Recortar()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  nombre: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(50)
  marca?: string | null;

  /** Obligatorio para facturarlo, igual que la marca */
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  modelo?: string | null;

  /** Sin precio publicado: null */
  @IsOptional()
  @EsDinero()
  precio?: string | null;

  @IsInt()
  @Min(0)
  @Max(100_000)
  stock: number;
}

export class CrearArticuloDto extends DatosArticuloDto {
  /** Obligatorio para quien ve todas las sucursales */
  @IsOptional()
  @IsInt()
  @Min(1)
  sucursalId?: number;
}

export class EditarArticuloDto extends PartialType(DatosArticuloDto, {
  skipNullProperties: false,
}) {
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

export class CambiarStockDto {
  /** Positivo suma, negativo resta. No puede ser 0 */
  @IsInt()
  @NotEquals(0)
  @Min(-100_000)
  @Max(100_000)
  cambio: number;
}

export class ArticuloRespuesta {
  id: number;
  sucursalId: number;
  categoria: string;
  nombre: string;
  marca: string | null;
  modelo: string | null;
  precio: string | null;
  stock: number;
  /** /img/... la sirve el frontend; /archivos/... la API */
  fotoUrl: string | null;
  activo: boolean;
}

export class ListaArticulos {
  datos: ArticuloRespuesta[];
  total: number;
}

export const aArticulo = (a: Articulo): ArticuloRespuesta => ({
  id: a.id,
  sucursalId: a.sucursalId,
  categoria: a.categoria,
  nombre: a.nombre,
  marca: a.marca,
  modelo: a.modelo,
  precio: a.precio === null ? null : aTexto(a.precio),
  stock: a.stock,
  fotoUrl: a.fotoUrl,
  activo: a.activo,
});
