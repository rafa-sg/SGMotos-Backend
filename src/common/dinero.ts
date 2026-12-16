import { Prisma } from '../generated/prisma/client.js';

export type Decimal = Prisma.Decimal;
export const Decimal = Prisma.Decimal;

export const CERO = new Decimal(0);

/** Redondea a centavos, con el medio centavo hacia arriba. */
export const redondear = (valor: Decimal): Decimal =>
  valor.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** El dinero viaja en JSON como texto ("1250.50") para no pasar por float. */
export const aTexto = (valor: Decimal): string => valor.toFixed(2);

export const sumar = (valores: Decimal[]): Decimal =>
  valores.reduce((total, valor) => total.plus(valor), CERO);
