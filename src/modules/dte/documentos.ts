import { CERO, Decimal, redondear, sumar } from '../../common/dinero.js';
import { valorCatalogo } from './catalogos/catalogos.js';
import {
  CON_IVA,
  identificacion,
  TASA,
  tipoItem,
  type Direccion,
  type Emisor,
  type Identidad,
  type LineaVenta,
  type PagoDte,
} from './factura.js';
import { redondear8 } from './json-dte.js';
import { montoEnLetras } from './letras.js';

/*
 * Crédito fiscal (03), nota de remisión (04), de crédito (05) y de débito (06).
 * A diferencia de la Factura, sus precios van sin IVA y el IVA va en el resumen.
 */

/** Un documento electrónico que se cita. */
export interface Relacionado {
  tipoDocumento: string;
  codigo: string;
  fecha: string;
}

export interface Receptor {
  nrc: string | null;
  nombre: string;
  codActividad: string;
  descActividad: string;
  nombreComercial: string | null;
  direccion: Direccion | null;
  telefono: string | null;
  correo: string | null;
}
export type ReceptorConNit = Receptor & { nit: string };
export type ReceptorConDocumento = Receptor & {
  tipoDocumento: string;
  numDocumento: string;
};

export const sinIva = (monto: Decimal): Decimal =>
  redondear8(monto.div(CON_IVA));

/** Los montos de cada línea ya van sin IVA. */
export function calcularNeto(lineas: LineaVenta[]) {
  const ventas = lineas.map((l) =>
    l.precioUnitario.times(l.cantidad).minus(l.descuento),
  );
  const suma = sumar(ventas);
  const gravado = redondear(suma);
  const iva = redondear(suma.times(TASA));
  return {
    ventas,
    /** Sin redondear a centavos. */
    suma,
    gravado,
    iva,
    descuentos: redondear(sumar(lineas.map((l) => l.descuento))),
    total: gravado.plus(iva),
  };
}

const relacionar = (r: Relacionado | null) =>
  r && [
    {
      tipoDocumento: r.tipoDocumento,
      tipoGeneracion: 2,
      numeroDocumento: r.codigo,
      fechaEmision: r.fecha,
    },
  ];

const cuerpo = (lineas: LineaVenta[], cita: string | null) => {
  const { ventas } = calcularNeto(lineas);
  return lineas.map((l, i) => ({
    numItem: i + 1,
    tipoItem: tipoItem(l),
    numeroDocumento: cita,
    codigo: null,
    codTributo: null,
    descripcion: l.descripcion,
    cantidad: l.cantidad,
    uniMedida: 59,
    precioUni: l.precioUnitario,
    montoDescu: l.descuento,
    ventaNoSuj: CERO,
    ventaExenta: CERO,
    ventaGravada: ventas[i],
    tributos: ['20'],
  }));
};

const ventasDelResumen = ({ gravado }: { gravado: Decimal }) => ({
  totalNoSuj: CERO,
  totalExenta: CERO,
  totalGravada: gravado,
  subTotalVentas: gravado,
});
const sinDescuentoGlobal = {
  descuNoSuj: CERO,
  descuExenta: CERO,
  descuGravada: CERO,
  porcentajeDescuento: CERO,
};
const tributos = (iva: Decimal) => [
  { codigo: '20', descripcion: valorCatalogo('015', '20', '1'), valor: iva },
];

export function construirCreditoFiscal(
  d: Identidad & {
    emisor: Emisor;
    receptor: ReceptorConNit;
    lineas: LineaVenta[];
    condicion: number;
    pagos: PagoDte[];
  },
) {
  const neto = calcularNeto(d.lineas);
  return {
    identificacion: identificacion('03', d),
    documentoRelacionado: null,
    emisor: d.emisor,
    receptor: d.receptor,
    otrosDocumentos: null,
    ventaTercero: null,
    cuerpoDocumento: cuerpo(d.lineas, null).map((item) => ({
      ...item,
      psv: CERO,
      noGravado: CERO,
    })),
    resumen: {
      ...ventasDelResumen(neto),
      ...sinDescuentoGlobal,
      totalDescu: neto.descuentos,
      tributos: tributos(neto.iva),
      subTotal: neto.gravado,
      ivaPerci: CERO,
      ivaRete: CERO,
      montoTotalOperacion: neto.total,
      totalNoGravado: CERO,
      totalPagar: neto.total,
      totalLetras: montoEnLetras(neto.total),
      saldoFavor: CERO,
      condicionOperacion: d.condicion,
      pagos: d.pagos,
      numPagoElectronico: null,
      observaciones: null,
    },
    apendice: null,
  };
}

export function construirRemision(
  d: Identidad & {
    emisor: Emisor;
    receptor: ReceptorConDocumento;
    /** CAT-025. */
    bienTitulo: string;
    relacionado: Relacionado | null;
    lineas: LineaVenta[];
    observaciones: string | null;
  },
) {
  const neto = calcularNeto(d.lineas);
  return {
    identificacion: identificacion('04', d),
    documentoRelacionado: relacionar(d.relacionado),
    emisor: d.emisor,
    receptor: { ...d.receptor, bienTitulo: d.bienTitulo },
    ventaTercero: null,
    cuerpoDocumento: cuerpo(d.lineas, d.relacionado?.codigo ?? null),
    resumen: {
      ...ventasDelResumen(neto),
      ...sinDescuentoGlobal,
      totalDescu: neto.descuentos,
      tributos: tributos(neto.iva),
      subTotal: neto.gravado,
      montoTotalOperacion: neto.total,
      totalLetras: montoEnLetras(neto.total),
      observaciones: d.observaciones,
    },
    apendice: null,
  };
}

/** El emisor de una nota no lleva los códigos de sucursal y caja. */
export function emisorDeNota({
  codEstable: _,
  codPuntoVenta: __,
  ...emisor
}: Emisor) {
  return emisor;
}

/** Ajusta un crédito fiscal: la de crédito resta y la de débito suma. */
export function construirNota(
  tipo: '05' | '06',
  d: Identidad & {
    emisor: Emisor;
    receptor: ReceptorConDocumento;
    relacionado: Relacionado;
    lineas: LineaVenta[];
    condicion: number;
  },
) {
  const neto = calcularNeto(d.lineas);
  return {
    identificacion: { ...identificacion(tipo, d), fusion: null },
    documentoRelacionado: relacionar(d.relacionado),
    emisor: emisorDeNota(d.emisor),
    receptor: d.receptor,
    ventaTercero: null,
    cuerpoDocumento: cuerpo(d.lineas, d.relacionado.codigo).map((item) => ({
      ...item,
      noGravado: CERO,
      ivaPerci: CERO,
      // Solo se usa al ajustar un comprobante de retención (campo 100).
      totalIva: CERO,
      ivaRete: CERO,
    })),
    resumen: {
      ...ventasDelResumen(neto),
      totalDescu: neto.descuentos,
      tributos: tributos(neto.iva),
      montoTotalOperacion: neto.total,
      ivaPerci: CERO,
      totalIva: CERO,
      ivaRete: CERO,
      totalNoGravado: CERO,
      totalPagar: neto.total,
      totalLetras: montoEnLetras(neto.total),
      condicionOperacion: d.condicion,
      ...(tipo === '06' && { numPagoElectronico: null }),
      observaciones: null,
      codigoRetencionMH: null,
    },
    apendice: null,
  };
}
