import { CERO, Decimal } from '../../common/dinero.js';
import { sumarMeses } from '../../common/fechas.js';
import {
  aplicarPago,
  estaEnMora,
  pendienteDe,
  type CuotaCobrable,
} from './aplicar-pago.js';

const d = (valor: string) => new Decimal(valor);
const f = (valor: string) => new Date(valor);
/** 5 % sin IVA: con 80 de capital pendiente son 4.00 */
const MORA = { moraPorcentaje: d('5'), ivaPorcentaje: CERO };

const cuota = (
  id: number,
  vence: string,
  extra: Partial<CuotaCobrable> = {},
): CuotaCobrable => ({
  id,
  fechaVencimiento: f(vence),
  capital: d('80'),
  interes: d('20'),
  capitalPagado: CERO,
  interesPagado: CERO,
  moraPagada: CERO,
  ...extra,
});

const enTexto = (r: ReturnType<typeof aplicarPago>) =>
  r.aplicaciones.map((a) => [
    a.cuotaId,
    a.mora.toFixed(2),
    a.interes.toFixed(2),
    a.capital.toFixed(2),
  ]);

describe('mora', () => {
  it('empieza el mes siguiente al vencimiento, también al cambiar de año', () => {
    expect(estaEnMora(f('2026-01-05'), f('2026-01-31'))).toBe(false);
    expect(estaEnMora(f('2026-01-31'), f('2026-02-01'))).toBe(true);
    expect(estaEnMora(f('2026-12-20'), f('2027-01-01'))).toBe(true);
  });

  it.each([
    ['26.33', '1.49'],
    ['61.83', '3.49'],
    ['66.00', '3.73'],
    ['51.42', '2.91'],
  ])('con IVA, %s de capital genera %s', (capital, mora) => {
    const { mora: calculada } = pendienteDe(
      cuota(1, '2026-09-10', { capital: d(capital) }),
      { moraPorcentaje: d('5'), ivaPorcentaje: d('13') },
      f('2026-11-10'),
    );
    expect(calculada.toFixed(2)).toBe(mora);
  });

  it('no se cobra en una cuota pagada ni dos veces en la misma cuota', () => {
    const hoy = f('2026-06-10');
    const pagada = cuota(1, '2026-01-10', {
      capitalPagado: d('80'),
      interesPagado: d('20'),
    });
    expect(pendienteDe(pagada, MORA, hoy).mora.isZero()).toBe(true);
    const conMoraPagada = cuota(2, '2026-01-10', { moraPagada: d('4') });
    expect(pendienteDe(conMoraPagada, MORA, hoy).mora.isZero()).toBe(true);
  });
});

describe('aplicarPago', () => {
  it('reproduce el cobro de 26.83 del sistema anterior', () => {
    const parcial = cuota(1, '2021-07-13', {
      capital: d('38.89'),
      interes: d('21'),
      capitalPagado: d('13.34'),
      interesPagado: d('21'),
    });
    const r = aplicarPago([parcial], d('26.83'), MORA, f('2026-12-15'));
    expect(enTexto(r)).toEqual([[1, '1.28', '0.00', '25.55']]);
    expect(r.sobrante.isZero()).toBe(true);
  });

  const hoy = f('2026-03-15');
  const cuotas = [cuota(1, '2026-02-10'), cuota(2, '2026-03-10')];

  it('cubre mora, interés y capital, desde la cuota más antigua', () => {
    const r = aplicarPago(cuotas, d('114'), MORA, hoy);
    expect(enTexto(r)).toEqual([
      [1, '4.00', '20.00', '80.00'],
      [2, '0.00', '10.00', '0.00'],
    ]);
    expect(r.sobrante.isZero()).toBe(true);
  });

  it('acepta abonos parciales', () => {
    const r = aplicarPago(cuotas, d('12.50'), MORA, hoy);
    expect(enTexto(r)).toEqual([[1, '4.00', '8.50', '0.00']]);
  });

  it('informa lo que sobra si el pago supera la deuda', () => {
    const r = aplicarPago(cuotas, d('210'), MORA, hoy);
    expect(r.sobrante.toFixed(2)).toBe('6.00');
  });
});

it('sumarMeses usa el último día si el mes es más corto', () => {
  const texto = (n: number) =>
    sumarMeses(f('2026-01-31'), n).toISOString().slice(0, 10);
  expect([1, 2, 3, 13].map(texto)).toEqual([
    '2026-02-28',
    '2026-03-31',
    '2026-04-30',
    '2027-02-28',
  ]);
});
