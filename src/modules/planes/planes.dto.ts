import { PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { EsDinero, EsPorcentaje, Recortar } from '../../common/validacion.js';
import type { Plan } from '../../generated/prisma/client.js';

export class CrearPlanDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  nombre: string;

  @IsInt()
  @Min(1)
  @Max(120)
  plazoMinimo: number;

  @IsInt()
  @Min(1)
  @Max(120)
  plazoMaximo: number;

  /** Porcentaje mensual sobre el monto financiado */
  @EsPorcentaje()
  tasa: string;

  /** Porcentaje del precio */
  @EsPorcentaje()
  primaMinimaPorcentaje: string;

  /** Porcentaje del capital pendiente de cada cuota vencida */
  @EsPorcentaje()
  moraPorcentaje: string;

  @EsDinero()
  gastosAdministrativos: string;

  /** Solo los planes activos se usan al cotizar */
  @IsBoolean()
  activo: boolean;
}

export class EditarPlanDto extends PartialType(CrearPlanDto, {
  skipNullProperties: false,
}) {}

export class PlanRespuesta {
  id: number;
  nombre: string;
  plazoMinimo: number;
  plazoMaximo: number;
  /** Porcentaje mensual sobre el monto financiado: "3" significa 3 % */
  tasa: string;
  primaMinimaPorcentaje: string;
  /** Porcentaje del capital pendiente de cada cuota vencida */
  moraPorcentaje: string;
  gastosAdministrativos: string;
  activo: boolean;
}

export const aPlan = (p: Plan): PlanRespuesta => ({
  id: p.id,
  nombre: p.nombre,
  plazoMinimo: p.plazoMinimo,
  plazoMaximo: p.plazoMaximo,
  tasa: p.tasa.toString(),
  primaMinimaPorcentaje: p.primaMinimaPorcentaje.toString(),
  moraPorcentaje: p.moraPorcentaje.toString(),
  gastosAdministrativos: aTexto(p.gastosAdministrativos),
  activo: p.activo,
});
