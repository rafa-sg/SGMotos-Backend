import { CERO, redondear, sumar, Decimal } from '../../common/dinero.js';
import type { Ambiente } from './ambiente.js';
import { redondear8 } from './json-dte.js';
import { montoEnLetras } from './letras.js';
import { TIPOS_DTE, type TipoDte } from './tipos-dte.js';

export const TASA = new Decimal('0.13');
export const CON_IVA = new Decimal('1.13');

export interface Direccion {
  departamento: string;
  municipio: string;
  distrito: string;
  complemento: string;
}

export interface LineaVenta {
  descripcion: string;
  cantidad: number;
  precioUnitario: Decimal;
  descuento: Decimal;
  /** Un cargo o un interés, no un producto. */
  esServicio?: boolean;
}

/** CAT-011: 1 bienes, 2 servicios. */
export const tipoItem = (l: LineaVenta) => (l.esServicio ? 2 : 1);

export interface Identidad {
  ambiente: Ambiente;
  numeroControl: string;
  /** En mayúsculas. */
  codigoGeneracion: string;
  /** AAAA-MM-DD y HH:MM:SS en El Salvador. */
  fecha: string;
  hora: string;
  /** Solo si se genera en contingencia. */
  contingencia?: MotivoContingencia | null;
}

export interface MotivoContingencia {
  /** CAT-005. */
  tipo: number;
  /** Solo con el tipo 5. */
  motivo: string | null;
}

/** En contingencia el modelo es diferido (Normativa 6.3). */
export const transmision = (c: MotivoContingencia | null | undefined) => ({
  tipoModelo: c ? 2 : 1,
  tipoOperacion: c ? 2 : 1,
  tipoContingencia: c?.tipo ?? null,
  motivoContin: c?.motivo ?? null,
});

export interface Emisor {
  nit: string;
  nrc: string;
  nombre: string;
  codActividad: string;
  descActividad: string;
  nombreComercial: string | null;
  direccion: Direccion;
  telefono: string;
  correo: string;
  codEstable: string;
  codPuntoVenta: string;
}

export interface PagoDte {
  codigo: string | null;
  montoPago: Decimal;
  referencia: string | null;
  plazo: string | null;
  periodo: number | null;
}

export interface DatosFactura extends Identidad {
  emisor: Emisor;
  receptor: {
    tipoDocumento: string | null;
    numDocumento: string | null;
    nrc: null;
    nombre: string;
    codActividad: null;
    descActividad: null;
    direccion: Direccion | null;
    telefono: string | null;
    correo: string | null;
  } | null;
  lineas: LineaVenta[];
  preciosIncluyenIva: boolean;
  /** CAT-016. */
  condicion: number;
  pagos: PagoDte[];
}

/** En la Factura los precios llevan el IVA incluido (Normativa, campo 87). */
export function calcularFactura(
  lineas: LineaVenta[],
  preciosIncluyenIva: boolean,
) {
  const final = (monto: Decimal) =>
    preciosIncluyenIva ? monto : redondear8(monto.times(CON_IVA));
  const items = lineas.map((l) => {
    const precioUni = final(l.precioUnitario);
    const montoDescu = final(l.descuento);
    const ventaGravada = precioUni.times(l.cantidad).minus(montoDescu);
    return {
      precioUni,
      montoDescu,
      ventaGravada,
      ivaItem: redondear8(ventaGravada.div(CON_IVA).times(TASA)),
    };
  });
  const total = (campo: 'ventaGravada' | 'montoDescu' | 'ivaItem') =>
    redondear(sumar(items.map((i) => i[campo])));
  return {
    items,
    total: total('ventaGravada'),
    descuentos: total('montoDescu'),
    iva: total('ivaItem'),
  };
}

export const identificacion = (tipoDte: TipoDte, d: Identidad) => ({
  version: TIPOS_DTE[tipoDte].version,
  ambiente: d.ambiente,
  tipoDte,
  numeroControl: d.numeroControl,
  codigoGeneracion: d.codigoGeneracion,
  ...transmision(d.contingencia),
  fecEmi: d.fecha,
  horEmi: d.hora,
  tipoMoneda: 'USD',
});

/** Arma la Factura (01) con los campos y el orden del schema fe-f-v2. */
export function construirFactura(d: DatosFactura) {
  const { items, total, descuentos, iva } = calcularFactura(
    d.lineas,
    d.preciosIncluyenIva,
  );
  return {
    identificacion: identificacion('01', d),
    documentoRelacionado: null,
    emisor: d.emisor,
    receptor: d.receptor,
    otrosDocumentos: null,
    ventaTercero: null,
    cuerpoDocumento: d.lineas.map((linea, i) => ({
      numItem: i + 1,
      tipoItem: tipoItem(linea),
      numeroDocumento: null,
      cantidad: linea.cantidad,
      codigo: null,
      codTributo: null,
      uniMedida: 59,
      descripcion: linea.descripcion,
      precioUni: items[i].precioUni,
      montoDescu: items[i].montoDescu,
      ventaNoSuj: CERO,
      ventaExenta: CERO,
      ventaGravada: items[i].ventaGravada,
      tributos: null,
      psv: CERO,
      noGravado: CERO,
      ivaItem: items[i].ivaItem,
    })),
    resumen: {
      totalNoSuj: CERO,
      totalExenta: CERO,
      totalGravada: total,
      subTotalVentas: total,
      descuNoSuj: CERO,
      descuExenta: CERO,
      descuGravada: CERO,
      porcentajeDescuento: CERO,
      totalDescu: descuentos,
      tributos: null,
      subTotal: total,
      ivaRete: CERO,
      montoTotalOperacion: total,
      totalNoGravado: CERO,
      totalPagar: total,
      totalLetras: montoEnLetras(total),
      totalIva: iva,
      saldoFavor: CERO,
      condicionOperacion: d.condicion,
      pagos: d.pagos,
      numPagoElectronico: null,
      observaciones: null,
    },
    apendice: null,
  };
}
