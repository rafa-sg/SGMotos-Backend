import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class FiltroCatalogoDto {
  /** Por defecto, la de EMPRESA_WEB_ID */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  empresaId?: number;
}

export class Existencia {
  sucursalId: number;
  sucursal: string;
  disponibles: number;
}

export class MotoCatalogo {
  id: number;
  clave: string;
  marca: string;
  nombre: string;
  categoria: string | null;
  cc: number | null;
  /** Precio de contado publicado; null: «Consultar precio» */
  precio: string | null;
  /** Precio anterior, tachado */
  antes: string | null;
  specs: Record<string, string> | null;
  fotos: string[];
  /** Solo sucursales visibles con unidades; vacío: por encargo */
  existencias: Existencia[];
}

export class ArticuloCatalogo {
  clave: string;
  categoria: string;
  nombre: string;
  marca: string | null;
  /** El menor de las sucursales; null: «Consultar precio» */
  precio: string | null;
  fotos: string[];
  /** Solo sucursales visibles con stock */
  existencias: Existencia[];
}
