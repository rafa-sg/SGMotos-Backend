import { IsEnum, IsOptional } from 'class-validator';
import { aTexto } from '../../common/dinero.js';
import { PaginaDto } from '../../common/validacion.js';
import { EstadoMoto, type Moto } from '../../generated/prisma/client.js';

export class BuscarMotosDto extends PaginaDto {
  @IsOptional()
  @IsEnum(EstadoMoto)
  estado?: EstadoMoto;
}

export class MotoRespuesta {
  id: number;
  sucursalId: number;
  chasis: string;
  motor: string;
  marca: string;
  modelo: string;
  anio: number;
  precio: string;
  estado: EstadoMoto;
}

export class ListaMotos {
  datos: MotoRespuesta[];
  total: number;
}

export const aMoto = (m: Moto): MotoRespuesta => ({
  ...m,
  precio: aTexto(m.precio),
});
