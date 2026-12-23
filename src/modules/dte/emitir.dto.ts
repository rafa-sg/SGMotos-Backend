import { IsIn, IsInt, IsOptional, Min } from 'class-validator';

export class EmitirDto {
  /** Caja que emite. Debe ser de la sucursal del contrato */
  @IsInt()
  @Min(1)
  puntoVentaId: number;

  /** 01 Factura, 03 crédito fiscal. Por defecto, 01 */
  @IsOptional()
  @IsIn(['01', '03'])
  tipoDocumento?: '01' | '03';
}
