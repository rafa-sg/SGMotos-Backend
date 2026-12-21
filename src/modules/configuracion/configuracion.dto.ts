import { PartialType } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { EsPorcentaje } from '../../common/validacion.js';
import {
  MetodoInteres,
  type Configuracion,
} from '../../generated/prisma/client.js';

class DatosConfiguracionDto {
  /** SALDO: cuota nivelada. FIJO: el mismo interés cada mes */
  @IsEnum(MetodoInteres)
  metodoInteres: MetodoInteres;

  /** Se suma al interés y a la mora */
  @EsPorcentaje()
  ivaPorcentaje: string;
}

export class EditarConfiguracionDto extends PartialType(DatosConfiguracionDto, {
  skipNullProperties: false,
}) {}

export class ConfiguracionRespuesta {
  metodoInteres: MetodoInteres;
  ivaPorcentaje: string;
}

export const aConfiguracion = (c: Configuracion): ConfiguracionRespuesta => ({
  metodoInteres: c.metodoInteres,
  ivaPorcentaje: c.ivaPorcentaje.toString(),
});
