import { CERO, Decimal, redondear, sumar } from '../../common/dinero.js';
import type { MetodoInteres } from '../../generated/prisma/client.js';

/** Condiciones de una cotización o de un contrato. */
export interface Condiciones {
  montoFinanciado: Decimal;
  /** Porcentaje mensual, sin IVA. */
  tasa: Decimal;
  plazoMeses: number;
  metodoInteres: MetodoInteres;
  ivaPorcentaje: Decimal;
}

export interface FilaCuota {
  numero: number;
  monto: Decimal;
  capital: Decimal;
  /** Incluye el IVA. */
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

/** Suma el IVA a un porcentaje de interés o de mora: 5 con IVA de 13 es 5.65. */
export const conIva = (porcentaje: Decimal, ivaPorcentaje: Decimal): Decimal =>
  porcentaje.times(ivaPorcentaje.plus(100)).div(100);

/** La última cuota absorbe los centavos del redondeo. */
export function calcularCredito(condiciones: Condiciones): Credito {
  const { montoFinanciado, plazoMeses, metodoInteres } = condiciones;
  const tasa = conIva(condiciones.tasa, condiciones.ivaPorcentaje).div(100);
  const interesDe = (monto: Decimal) => redondear(monto.times(tasa));
  const nivelada = metodoInteres === 'SALDO' && !tasa.isZero();

  const cuota = nivelada
    ? redondear(
        montoFinanciado
          .times(tasa)
          .div(new Decimal(1).minus(tasa.plus(1).pow(-plazoMeses))),
      )
    : redondear(montoFinanciado.div(plazoMeses)).plus(
        interesDe(montoFinanciado),
      );

  const filas: FilaCuota[] = [];
  let saldo = montoFinanciado;
  for (let numero = 1; numero <= plazoMeses; numero++) {
    const interes = interesDe(nivelada ? saldo : montoFinanciado);
    const capital = numero === plazoMeses ? saldo : cuota.minus(interes);
    saldo = saldo.minus(capital);
    filas.push({ numero, monto: capital.plus(interes), capital, interes });
  }

  return { cuota, totalIntereses: sumar(filas.map((f) => f.interes)), filas };
}

export const calcularPrimaMinima = (
  precio: Decimal,
  porcentaje: Decimal,
): Decimal =>
  porcentaje.isZero() ? CERO : redondear(precio.times(porcentaje).div(100));
