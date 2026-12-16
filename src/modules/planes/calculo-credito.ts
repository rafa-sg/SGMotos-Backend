import { CERO, redondear, type Decimal } from '../../common/dinero.js';

export interface FilaCuota {
  numero: number;
  monto: Decimal;
  capital: Decimal;
  interes: Decimal;
}

export interface Credito {
  cuota: Decimal;
  totalIntereses: Decimal;
  filas: FilaCuota[];
}

/** Los gastos se descuentan de la prima, así que aumentan lo financiado. */
export const calcularFinanciado = (
  precio: Decimal,
  prima: Decimal,
  gastos: Decimal,
): Decimal => precio.minus(prima.minus(gastos));

/**
 * Interés fijo: la tasa mensual se aplica siempre al monto financiado, no al
 * saldo. La última cuota absorbe los centavos del redondeo del capital.
 */
export function calcularCredito(
  monto: Decimal,
  tasaMensual: Decimal,
  plazoMeses: number,
): Credito {
  const interes = redondear(monto.times(tasaMensual).div(100));
  const capital = redondear(monto.div(plazoMeses));

  const filas: FilaCuota[] = [];
  for (let numero = 1; numero <= plazoMeses; numero++) {
    const propio =
      numero === plazoMeses
        ? monto.minus(capital.times(plazoMeses - 1))
        : capital;
    filas.push({
      numero,
      monto: propio.plus(interes),
      capital: propio,
      interes,
    });
  }

  return {
    cuota: capital.plus(interes),
    totalIntereses: interes.times(plazoMeses),
    filas,
  };
}

export const calcularPrimaMinima = (
  precio: Decimal,
  porcentaje: Decimal,
): Decimal =>
  porcentaje.isZero() ? CERO : redondear(precio.times(porcentaje).div(100));
