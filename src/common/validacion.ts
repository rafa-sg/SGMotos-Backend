import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Monto en texto con hasta 2 decimales. Rechaza números para evitar float. */
export const EsDinero = () =>
  applyDecorators(
    ApiProperty({ type: String, example: '1250.50' }),
    Matches(/^\d{1,9}(\.\d{1,2})?$/, {
      message: '$property debe ser un texto como "1250.50"',
    }),
  );

/** Porcentaje en texto, de 0 a 99.99. */
export const EsPorcentaje = () =>
  applyDecorators(
    ApiProperty({ type: String, example: '3.5' }),
    Matches(/^\d{1,2}(\.\d{1,2})?$/, {
      message: '$property debe ser un texto como "3.5"',
    }),
  );

export const Recortar = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class PaginaDto {
  /** Texto a buscar */
  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(100)
  buscar?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  pagina: number = 1;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  porPagina: number = 25;
}

export const aPagina = ({ pagina, porPagina }: PaginaDto) => ({
  skip: (pagina - 1) * porPagina,
  take: porPagina,
});
