import { Decimal, sumar } from '../../common/dinero.js';
import {
  calcularCredito,
  calcularFinanciado,
  calcularPrimaMinima,
  type Condiciones,
} from './calculo-credito.js';

const d = (valor: string) => new Decimal(valor);

const calcular = (
  monto: string | Decimal,
  plazoMeses: number,
  otras: Partial<Condiciones> = {},
) =>
  calcularCredito({
    montoFinanciado: new Decimal(monto),
    plazoMeses,
    tasa: d('3'),
    metodoInteres: 'FIJO',
    ivaPorcentaje: d('13'),
    ...otras,
  });

const enTexto = (fila: { capital: Decimal; interes: Decimal }) => [
  fila.capital.toFixed(2),
  fila.interes.toFixed(2),
];

describe('casos del brief, con IVA incluido en el interés', () => {
  it('FIJO, 158 a 6 cuotas: 26.33 + 5.36 = 31.69', () => {
    const { cuota, filas } = calcular('158', 6);
    expect(cuota.toFixed(2)).toBe('31.69');
    expect(enTexto(filas[0])).toEqual(['26.33', '5.36']);
  });

  it('FIJO, 1200 a 12 cuotas: 140.68 y 488.16 de interés', () => {
    const { cuota, totalIntereses } = calcular('1200', 12);
    expect(cuota.toFixed(2)).toBe('140.68');
    expect(totalIntereses.toFixed(2)).toBe('488.16');
  });

  it('SALDO, 1200 a 12 cuotas: 123.38 y 280.53 de interés', () => {
    const { cuota, totalIntereses, filas } = calcular('1200', 12, {
      metodoInteres: 'SALDO',
    });
    expect(cuota.toFixed(2)).toBe('123.38');
    expect(enTexto(filas[0])).toEqual(['82.70', '40.68']);
    expect(totalIntereses.toFixed(2)).toBe('280.53');
  });
});

describe('contratos reales de 2026, sin datos del cliente', () => {
  // La última cuota es la original: los pagos le restaron después centavos.
  it.each([
    ['1649', '330', 12, '1354.00', '158.73', '112.83', '45.90', '112.87'],
    // Calculadora del sistema anterior: 68.22 de interés y 8.87 de IVA.
    ['2799', '560', 12, '2274.00', '266.59', '189.50', '77.09', '189.50'],
    ['1799', '200', 30, '1634.00', '109.86', '54.47', '55.39', '54.37'],
    ['1049', '210', 12, '874.00', '102.46', '72.83', '29.63', '72.87'],
  ])(
    'precio %s y prima %s a %i meses',
    (precio, prima, meses, financiado, cuota, capital, interes, ultima) => {
      const monto = calcularFinanciado(d(precio), d(prima), d('35'));
      expect(monto.toFixed(2)).toBe(financiado);
      const credito = calcular(monto, meses);
      expect(credito.cuota.toFixed(2)).toBe(cuota);
      expect(credito.filas.map(enTexto)).toEqual([
        ...Array.from({ length: meses - 1 }, () => [capital, interes]),
        [ultima, interes],
      ]);
    },
  );
});

describe('contratos antiguos, sin IVA', () => {
  const sinIva = { ivaPorcentaje: d('0') };

  it('calculadora: 20000 con prima 10 a 12 meses da 2269.50', () => {
    const financiado = calcularFinanciado(d('20000'), d('10'), d('35'));
    expect(financiado.toFixed(2)).toBe('20025.00');
    expect(calcular(financiado, 12, sinIva).cuota.toFixed(2)).toBe('2269.50');
  });

  it('contrato de 700 a 18 meses: 38.89 + 21.00, la última con 38.87', () => {
    const { filas, cuota } = calcular('700', 18, sinIva);
    expect(cuota.toFixed(2)).toBe('59.89');
    expect(filas.map(enTexto)).toEqual([
      ...Array.from({ length: 17 }, () => ['38.89', '21.00']),
      ['38.87', '21.00'],
    ]);
  });
});

it.each(['FIJO', 'SALDO'] as const)(
  '%s con tasa 0 reparte el monto sin intereses',
  (metodoInteres) => {
    const credito = calcular('1000', 3, { tasa: d('0'), metodoInteres });
    expect(credito.filas.map((f) => f.monto.toFixed(2))).toEqual([
      '333.33',
      '333.33',
      '333.34',
    ]);
    expect(credito.totalIntereses.isZero()).toBe(true);
  },
);

it.each(['FIJO', 'SALDO'] as const)(
  '%s cuadra al centavo en todos los plazos',
  (metodoInteres) => {
    for (const monto of ['999.99', '1234.56', '2750', '4999.01']) {
      for (let plazo = 3; plazo <= 24; plazo++) {
        const { cuota, filas, totalIntereses } = calcular(monto, plazo, {
          tasa: d('4'),
          metodoInteres,
        });
        expect(sumar(filas.map((f) => f.capital)).equals(monto)).toBe(true);
        expect(sumar(filas.map((f) => f.interes)).equals(totalIntereses)).toBe(
          true,
        );
        // Solo la última puede variar, y en centavos.
        expect(filas.slice(0, -1).every((f) => f.monto.equals(cuota))).toBe(
          true,
        );
        expect(filas[plazo - 1].monto.minus(cuota).abs().lessThan('0.25')).toBe(
          true,
        );
      }
    }
  },
);

it('calcula la prima mínima en centavos exactos', () => {
  expect(calcularPrimaMinima(d('1999.99'), d('15')).toFixed(2)).toBe('300.00');
  expect(calcularPrimaMinima(d('1999.99'), d('0')).toFixed(2)).toBe('0.00');
});
