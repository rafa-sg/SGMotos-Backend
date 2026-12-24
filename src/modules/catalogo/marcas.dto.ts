import { IsString, MaxLength, MinLength } from 'class-validator';
import { Recortar } from '../../common/validacion.js';

export class DatosMarcaDto {
  @Recortar()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  nombre: string;
}

export class MarcaRespuesta {
  id: number;
  nombre: string;
  /** /img/... la sirve el frontend; /archivos/... la API */
  logoUrl: string | null;
  /** Cuántos modelos la usan */
  modelos: number;
  /** Modelos con ficha para la web (con clave) */
  modelosWeb: number;
  /** Motos de la marca, en cualquier estado y en todas las sucursales */
  motos: number;
}

export class MarcaCatalogo {
  id: number;
  nombre: string;
  logoUrl: string | null;
}
