import { Decimal, sumar } from '../../common/dinero.js';
import {
  calcularCredito,
  calcularFinanciado,
  calcularPrimaMinima,
} from './calculo-credito.js';

const d = (valor: string) => new Decimal(valor);

describe('igual que el sistema anterior', () => {
  it('calculadora: 20000 con prima 10 a 12 meses da 2269.50', () => {
    const financiado = calcularFinanciado(d('20000'), d('10'), d('35'));
    expect(financiado.toFixed(2)).toBe('20025.00');
    expect(calcularCredito(financiado, d('3'), 12).cuota.toFixed(2)).toBe(
      '2269.50',
    );
  });

  it('contrato de 700 a 18 meses: 38.89 + 21.00, la última con 38.87', () => {
    const { filas, cuota } = calcularCredito(d('700'), d('3'), 18);
    expect(cuota.toFixed(2)).toBe('59.89');
    expect(filas).toHaveLength(18);
    expect(filas.every((f) => f.interes.equals('21'))).toBe(true);
    expect(filas.slice(0, 17).every((f) => f.capital.equals('38.89'))).toBe(
      true,
    );
    expect(filas[17].capital.toFixed(2)).toBe('38.87');
  });
});

it('con tasa 0 reparte el monto sin intereses', () => {
  const credito = calcularCredito(d('1000'), d('0'), 3);
  expect(credito.filas.map((f) => f.monto.toFixed(2))).toEqual([
    '333.33',
    '333.33',
    '333.34',
  ]);
  expect(credito.totalIntereses.isZero()).toBe(true);
});

it('capital e interés cuadran al centavo en todos los plazos', () => {
  for (const monto of ['999.99', '1234.56', '2750', '4999.01']) {
    for (let plazo = 3; plazo <= 24; plazo++) {
      const { filas, totalIntereses } = calcularCredito(
        d(monto),
        d('3.25'),
        plazo,
      );
      expect(sumar(filas.map((f) => f.capital)).equals(monto)).toBe(true);
      expect(sumar(filas.map((f) => f.interes)).equals(totalIntereses)).toBe(
        true,
      );
    }
  }
});

it('calcula la prima mínima en centavos exactos', () => {
  expect(calcularPrimaMinima(d('1999.99'), d('15')).toFixed(2)).toBe('300.00');
  expect(calcularPrimaMinima(d('1999.99'), d('0')).toFixed(2)).toBe('0.00');
});
