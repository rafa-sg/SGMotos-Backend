import { Decimal } from '../../common/dinero.js';
import { calcularNeto, sinIva } from './documentos.js';
import { calcularFactura, type LineaVenta } from './factura.js';
import { aJsonDte, leerJsonDte } from './json-dte.js';

const linea = (precio: Decimal, descuento = new Decimal(0)): LineaVenta => ({
  descripcion: 'Producto',
  cantidad: 1,
  precioUnitario: precio,
  descuento,
});
const neta = (l: LineaVenta) =>
  linea(sinIva(l.precioUnitario), sinIva(l.descuento));

describe('crédito fiscal', () => {
  it('separa el IVA: 2799.00 es 2476.99 + 322.01', () => {
    const { gravado, iva, total } = calcularNeto([
      linea(sinIva(new Decimal('2799'))),
    ]);
    expect([gravado, iva, total].map((m) => m.toFixed(2))).toEqual([
      '2476.99',
      '322.01',
      '2799.00',
    ]);
  });

  it('cobra lo mismo que la Factura, al centavo', () => {
    for (let centavos = 1; centavos <= 30_000; centavos++) {
      const precio = new Decimal(centavos).div(100);
      const total = calcularNeto([linea(sinIva(precio))]).total;
      if (!total.equals(precio)) throw new Error(`Falla en ${precio}`);
    }
  });

  it.each([true, false])(
    'también con varias líneas y descuentos (incluyen IVA: %s)',
    (incluyen) => {
      for (let n = 1; n <= 2_000; n++) {
        const lineas = Array.from({ length: (n % 5) + 1 }, (_, i) =>
          linea(
            new Decimal(10_000 + ((n * 7919 + i * 104_729) % 500_000)).div(100),
            new Decimal((n * 31 + i * 17) % 5_000).div(100),
          ),
        );
        const factura = calcularFactura(lineas, incluyen).total;
        const { total } = calcularNeto(incluyen ? lineas.map(neta) : lineas);
        if (!total.equals(factura)) {
          throw new Error(`Caso ${n}: ${total} y ${factura}`);
        }
      }
    },
  );
});

it('lee un documento guardado sin perder decimales', () => {
  const texto = '{"monto":12345678901.12345678,"n":[1,null,"a"]}';
  expect(aJsonDte(leerJsonDte(texto))).toBe(texto);
});
