import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Decimal } from '../../common/dinero.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Los datos que debe llevar cada producto en el documento, o un error. */
export function describirMoto(
  moto: Prisma.MotoGetPayload<{ include: { modelo: true } }> | null | undefined,
) {
  if (!moto) throw new ConflictException('La moto no está disponible');
  if (!moto.color) {
    throw new UnprocessableEntityException('Falta el color de la moto');
  }
  const { marca, nombre } = moto.modelo;
  return `Motocicleta marca ${marca}, modelo ${nombre}, año ${moto.anio}, color ${moto.color}, chasis ${moto.chasis}, motor ${moto.motor}`;
}

export function describirArticulo(
  articulo:
    | {
        nombre: string;
        marca: string | null;
        modelo: string | null;
        precio: Decimal | null;
      }
    | null
    | undefined,
  serie: string,
) {
  if (!articulo) throw new ConflictException('El artículo no está disponible');
  const { nombre, marca, modelo, precio } = articulo;
  if (!marca || !modelo || !precio || precio.lte(0)) {
    throw new UnprocessableEntityException(
      `A ${nombre} le falta marca, modelo o precio`,
    );
  }
  return {
    precio,
    descripcion: `${nombre}, marca ${marca}, modelo ${modelo}, serie ${serie}`,
  };
}
