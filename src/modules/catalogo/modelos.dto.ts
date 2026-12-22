import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { EsDinero, Recortar } from '../../common/validacion.js';
import type { Modelo } from '../../generated/prisma/client.js';

export const MAXIMO_FOTOS = 12;

export class EditarModeloDto {
  /** Identificador de la web, en minúsculas: letras, números y guiones */
  @IsOptional()
  @Recortar()
  @Matches(/^[a-z0-9][a-z0-9-]{0,49}$/, {
    message: 'clave lleva minúsculas, números y guiones',
  })
  clave?: string | null;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(50)
  categoria?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3000)
  cc?: number | null;

  /** null: «Consultar precio» */
  @IsOptional()
  @EsDinero()
  precioWeb?: string | null;

  @IsOptional()
  @EsDinero()
  precioAntes?: string | null;

  /** { "Potencia": "15 hp", ... } en el orden en que se muestra */
  @IsOptional()
  @IsObject()
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    nullable: true,
  })
  specs?: Record<string, string> | null;

  @IsOptional()
  @IsBoolean()
  visibleEnWeb?: boolean;

  /** Para reordenar o quitar: solo rutas que el modelo ya tiene */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAXIMO_FOTOS)
  @IsString({ each: true })
  fotos?: string[];
}

export class QuitarFotoDto {
  @IsString()
  @MaxLength(300)
  ruta: string;
}

export class ModeloRespuesta {
  id: number;
  clave: string | null;
  marca: string;
  nombre: string;
  categoria: string | null;
  cc: number | null;
  precioWeb: string | null;
  precioAntes: string | null;
  specs: Record<string, string> | null;
  /** /img/... la sirve el frontend; /archivos/... la API */
  fotos: string[];
  visibleEnWeb: boolean;
  /** Unidades DISPONIBLE en las sucursales que ves */
  disponibles: number;
}

export const aModelo = (m: Modelo, disponibles: number): ModeloRespuesta => ({
  id: m.id,
  clave: m.clave,
  marca: m.marca,
  nombre: m.nombre,
  categoria: m.categoria,
  cc: m.cc,
  precioWeb: m.precioWeb && aTexto(m.precioWeb),
  precioAntes: m.precioAntes && aTexto(m.precioAntes),
  specs: m.specs as Record<string, string> | null,
  fotos: m.fotos,
  visibleEnWeb: m.visibleEnWeb,
  disponibles,
});
