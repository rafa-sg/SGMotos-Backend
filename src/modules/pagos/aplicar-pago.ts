import { CERO, Decimal, redondear, sumar } from '../../common/dinero.js';
import { conIva } from '../planes/calculo-credito.js';

export interface CuotaCobrable {
  id: number;
  fechaVencimiento: Date;
  capital: Decimal;
  interes: Decimal;
  capitalPagado: Decimal;
  interesPagado: Decimal;
  moraPagada: Decimal;
}

/** Condiciones de mora que guarda el contrato. */
export interface Mora {
  moraPorcentaje: Decimal;
  ivaPorcentaje: Decimal;
}

export interface Montos {
  capital: Decimal;
  interes: Decimal;
  mora: Decimal;
}

const mesAbsoluto = (fecha: Date) =>
  fecha.getUTCFullYear() * 12 + fecha.getUTCMonth();

/** Igual que el sistema anterior: hay mora desde el mes siguiente al vencimiento. */
export const estaEnMora = (vencimiento: Date, hoy: Date): boolean =>
  mesAbsoluto(hoy) > mesAbsoluto(vencimiento);

export const totalDe = (m: Montos): Decimal =>
  m.mora.plus(m.interes).plus(m.capital);

/**
 * Lo que falta pagar de una cuota. La mora es un porcentaje del capital
 * pendiente más IVA, una sola vez: lo ya cobrado de mora se descuenta.
 */
export function pendienteDe(
  cuota: CuotaCobrable,
  condiciones: Mora,
  hoy: Date,
): Montos {
  const capital = cuota.capital.minus(cuota.capitalPagado);
  const interes = cuota.interes.minus(cuota.interesPagado);
  const debeMora =
    capital.plus(interes).greaterThan(0) &&
    estaEnMora(cuota.fechaVencimiento, hoy);
  const mora = debeMora
    ? Decimal.max(
        redondear(
          capital
            .times(
              conIva(condiciones.moraPorcentaje, condiciones.ivaPorcentaje),
            )
            .div(100),
        ).minus(cuota.moraPagada),
        CERO,
      )
    : CERO;
  return { capital, interes, mora };
}

/**
 * Reparte un pago desde la cuota más antigua. En cada una cubre primero la
 * mora, luego el interés y al final el capital. Las cuotas deben venir en orden.
 */
export function aplicarPago(
  cuotas: CuotaCobrable[],
  monto: Decimal,
  condiciones: Mora,
  hoy: Date,
) {
  const aplicaciones: ({ cuotaId: number } & Montos)[] = [];
  let resto = monto;

  for (const cuota of cuotas) {
    if (resto.isZero()) break;
    const pendiente = pendienteDe(cuota, condiciones, hoy);
    if (totalDe(pendiente).isZero()) continue;

    const mora = Decimal.min(resto, pendiente.mora);
    resto = resto.minus(mora);
    const interes = Decimal.min(resto, pendiente.interes);
    resto = resto.minus(interes);
    const capital = Decimal.min(resto, pendiente.capital);
    resto = resto.minus(capital);
    aplicaciones.push({ cuotaId: cuota.id, mora, interes, capital });
  }

  return {
    aplicaciones,
    sobrante: resto,
    mora: sumar(aplicaciones.map((a) => a.mora)),
    interes: sumar(aplicaciones.map((a) => a.interes)),
    capital: sumar(aplicaciones.map((a) => a.capital)),
  };
}
