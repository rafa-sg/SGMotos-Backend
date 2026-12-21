import { IsString, MaxLength, MinLength } from 'class-validator';
import { Recortar } from '../../common/validacion.js';

export class LoginDto {
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  usuario: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  clave: string;
}

export class UsuarioRespuesta {
  id: number;
  usuario: string;
  nombre: string;
  rol: string;
  empresaId: number;
  sucursalId: number | null;
  todasLasSucursales: boolean;
  permisos: string[];
}
