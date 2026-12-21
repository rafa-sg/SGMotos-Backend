import { IsString, MaxLength, MinLength } from 'class-validator';
import { Recortar } from './validacion.js';

export class AnularDto {
  @Recortar()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motivo: string;
}

export class AnulacionRespuesta {
  motivo: string;
  usuario: string;
  fecha: Date;
}

/** Sirve para contratos y pagos: los dos guardan los mismos tres datos. */
export const aAnulacion = (registro: {
  motivoAnulacion: string | null;
  anuladoPor: { nombre: string } | null;
  anuladoEn: Date | null;
}): AnulacionRespuesta | null =>
  registro.motivoAnulacion && registro.anuladoPor && registro.anuladoEn
    ? {
        motivo: registro.motivoAnulacion,
        usuario: registro.anuladoPor.nombre,
        fecha: registro.anuladoEn,
      }
    : null;
