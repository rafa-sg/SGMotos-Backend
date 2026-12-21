import { applyDecorators } from '@nestjs/common';
import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginaDto, Recortar } from '../../common/validacion.js';
import type { Prisma } from '../../generated/prisma/client.js';

export class BuscarUsuariosDto extends PaginaDto {
  /** Sin él salen activos e inactivos */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  activo?: boolean;
}

class DatosUsuarioDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  nombre: string;

  @IsInt()
  @Min(1)
  rolId: number;

  /** Obligatoria para los roles que solo ven su sucursal. El administrador no lleva */
  @IsOptional()
  @IsInt()
  @Min(1)
  sucursalId?: number | null;
}

/** Al menos 8 caracteres. Nunca se devuelve */
const Clave = () => applyDecorators(IsString(), MinLength(8), MaxLength(200));

export class CrearUsuarioDto extends DatosUsuarioDto {
  /**
   * Nombre para iniciar sesión. Se guarda en minúsculas
   * @example "vendedor4"
   */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @Matches(/^[a-z0-9._-]{3,50}$/, {
    message:
      'usuario lleva de 3 a 50 letras sin tildes, números, puntos, guiones o guiones bajos',
  })
  usuario: string;

  @Clave()
  clave: string;
}

export class EditarUsuarioDto extends PartialType(DatosUsuarioDto, {
  skipNullProperties: false,
}) {
  /** Un usuario inactivo no puede iniciar sesión. Al desactivarlo se cierran sus sesiones */
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  /** Clave nueva. Al cambiarla se cierran sus sesiones */
  @IsOptional()
  @Clave()
  clave?: string;
}

export class RolRespuesta {
  id: number;
  nombre: string;
}

export class UsuarioDetalle {
  id: number;
  usuario: string;
  nombre: string;
  rolId: number;
  rol: string;
  sucursalId: number | null;
  sucursal: string | null;
  activo: boolean;
  creadoEn: Date;
}

export class ListaUsuarios {
  datos: UsuarioDetalle[];
  total: number;
}

export const incluirEnUsuario = {
  rol: { select: { nombre: true } },
  sucursal: { select: { nombre: true } },
} satisfies Prisma.UsuarioInclude;

export const aUsuario = (
  u: Prisma.UsuarioGetPayload<{ include: typeof incluirEnUsuario }>,
): UsuarioDetalle => ({
  id: u.id,
  usuario: u.usuario,
  nombre: u.nombre,
  rolId: u.rolId,
  rol: u.rol.nombre,
  sucursalId: u.sucursalId,
  sucursal: u.sucursal?.nombre ?? null,
  activo: u.activo,
  creadoEn: u.creadoEn,
});
