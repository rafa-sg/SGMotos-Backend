import { CERO, sumar, type Decimal } from '../../common/dinero.js';
import { diasEntre } from '../../common/fechas.js';
import type { EstadoContrato } from '../../generated/prisma/client.js';
import {
  pendienteDe,
  totalDe,
  type CuotaCobrable,
  type Montos,
  type Mora,
} from '../pagos/aplicar-pago.js';

export interface ContratoConCuotas<C extends CuotaCobrable> extends Mora {
  estado: EstadoContrato;
  /** En orden de número */
  cuotas: C[];
}

export interface CuotaConEstado<C> {
  cuota: C;
  pendiente: Montos;
  total: Decimal;
  pagada: boolean;
}

/**
 * Lo que debe un contrato a una fecha. La lista del contrato, la de contratos
 * y el resumen del cliente usan esta misma cuenta.
 */
export function estadoDeCuenta<C extends CuotaCobrable>(
  c: ContratoConCuotas<C>,
  fecha: Date,
) {
  const cobrable = c.estado === 'FIRMADO';
  const cuotas: CuotaConEstado<C>[] = c.cuotas.map((cuota) => {
    const pendiente = pendienteDe(cuota, c, fecha);
    // Solo los contratos vigentes generan mora.
    if (!cobrable) pendiente.mora = CERO;
    const total = totalDe(pendiente);
    return { cuota, pendiente, total, pagada: total.isZero() };
  });

  // Un contrato anulado o finalizado conserva sus cuotas, pero no se cobra.
  const porCobrar = cobrable ? cuotas.filter((x) => !x.pagada) : [];
  // R7: la que vence hoy ya es exigible, pero vencida es desde mañana.
  const exigibles = porCobrar.filter((x) => x.cuota.fechaVencimiento <= fecha);
  const atrasadas = porCobrar.filter((x) => x.cuota.fechaVencimiento < fecha);
  const proxima =
    porCobrar.find((x) => x.cuota.fechaVencimiento >= fecha) ?? null;

  return {
    cobrable,
    cuotas,
    exigibles,
    atrasadas,
    proxima,
    capitalRestante: sumar(cuotas.map((x) => x.pendiente.capital)),
    moraPendiente: sumar(cuotas.map((x) => x.pendiente.mora)),
    exigibleHoy: sumar(exigibles.map((x) => x.total)),
    totalPendiente: sumar(porCobrar.map((x) => x.total)),
    /** Días desde el vencimiento de la cuota impaga más antigua; 0 si no hay */
    diasAtraso: atrasadas.length
      ? diasEntre(atrasadas[0].cuota.fechaVencimiento, fecha)
      : 0,
  };
}
