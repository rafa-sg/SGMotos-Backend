import { Decimal } from '../../common/dinero.js';
import { calcularFactura, type LineaVenta } from './factura.js';
import { montoEnLetras } from './letras.js';

const linea = (precio: string, descuento = '0', cantidad = 1): LineaVenta => ({
  descripcion: 'x',
  cantidad,
  precioUnitario: new Decimal(precio),
  descuento: new Decimal(descuento),
});

describe('calcularFactura', () => {
  it('saca el IVA de adentro cuando los precios ya lo incluyen', () => {
    const f = calcularFactura([linea('1130.00')], true);
    expect(f.total.toString()).toBe('1130');
    expect(f.iva.toString()).toBe('130');
  });

  it('agrega el IVA cuando los precios no lo incluyen', () => {
    const f = calcularFactura([linea('1000.00')], false);
    expect(f.total.toString()).toBe('1130');
    expect(f.iva.toString()).toBe('130');
  });

  it('calcula el IVA después del descuento', () => {
    const f = calcularFactura([linea('1230.00', '100.00')], true);
    expect(f.total.toString()).toBe('1130');
    expect(f.descuentos.toString()).toBe('100');
    expect(f.iva.toString()).toBe('130');
  });

  it('redondea el resumen, no cada línea', () => {
    // Cada IVA es 0.01150442…: redondeados suman 0.03; sin redondear, 0.0345.
    const f = calcularFactura(
      [linea('0.10'), linea('0.10'), linea('0.10')],
      true,
    );
    expect(f.items[0].ivaItem.toString()).toBe('0.01150442');
    expect(f.iva.toString()).toBe('0.03');
  });
});

describe('montoEnLetras', () => {
  it.each([
    ['0.05', 'CERO 05/100 DÓLARES'],
    ['1', 'UN 00/100 DÓLARES'],
    ['21.10', 'VEINTIÚN 10/100 DÓLARES'],
    ['100', 'CIEN 00/100 DÓLARES'],
    ['1130.50', 'MIL CIENTO TREINTA 50/100 DÓLARES'],
    ['31001', 'TREINTA Y UN MIL UN 00/100 DÓLARES'],
    ['1000000', 'UN MILLÓN DE 00/100 DÓLARES'],
  ])('%s', (monto, letras) => {
    expect(montoEnLetras(new Decimal(monto))).toBe(letras);
  });
});
