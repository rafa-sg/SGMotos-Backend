import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { aAnulacion, AnulacionRespuesta } from '../../common/anulacion.dto.js';
import { aTexto } from '../../common/dinero.js';
import { EsDinero, Recortar } from '../../common/validacion.js';
import type { Prisma } from '../../generated/prisma/client.js';

export class CalcularPagoDto {
  /** Monto que se aplica a las cuotas */
  @EsDinero()
  monto: string;
}

export class RegistrarPagoDto extends CalcularPagoDto {
  /** UUID que genera el frontend por cada cobro. Si se reintenta, se envía el mismo */
  @IsUUID()
  claveIdempotencia: string;

  /** Efectivo que entrega el cliente. El cambio lo calcula la API */
  @EsDinero()
  recibido: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(500)
  comentario?: string;
}

export class AplicacionRespuesta {
  cuota: number;
  capital: string;
  interes: string;
  mora: string;
}

export class DesglosePago {
  monto: string;
  mora: string;
  interes: string;
  capital: string;
  /** Capital que quedaría pendiente después del pago */
  capitalRestante: string;
}

export class PagoRespuesta {
  id: number;
  fecha: Date;
  contratoId: number;
  numeroContrato: number;
  cajero: string;
  monto: string;
  capital: string;
  interes: string;
  mora: string;
  recibido: string;
  cambio: string;
  /** Capital que quedó pendiente después de este pago */
  capitalRestante: string;
  comentario: string | null;
  /** Solo en pagos anulados */
  anulacion: AnulacionRespuesta | null;
  cuotas: AplicacionRespuesta[];
}

export const incluirEnPago = {
  contrato: { select: { numero: true } },
  usuario: { select: { nombre: true } },
  anuladoPor: { select: { nombre: true } },
  cuotas: {
    include: { cuota: { select: { numero: true } } },
    orderBy: { cuota: { numero: 'asc' } },
  },
} satisfies Prisma.PagoInclude;

export const aPago = (
  p: Prisma.PagoGetPayload<{ include: typeof incluirEnPago }>,
): PagoRespuesta => ({
  id: p.id,
  fecha: p.creadoEn,
  contratoId: p.contratoId,
  numeroContrato: p.contrato.numero,
  cajero: p.usuario.nombre,
  monto: aTexto(p.monto),
  capital: aTexto(p.capital),
  interes: aTexto(p.interes),
  mora: aTexto(p.mora),
  recibido: aTexto(p.recibido),
  cambio: aTexto(p.cambio),
  capitalRestante: aTexto(p.capitalRestante),
  comentario: p.comentario,
  anulacion: aAnulacion(p),
  cuotas: p.cuotas.map((a) => ({
    cuota: a.cuota.numero,
    capital: aTexto(a.capital),
    interes: aTexto(a.interes),
    mora: aTexto(a.mora),
  })),
});
