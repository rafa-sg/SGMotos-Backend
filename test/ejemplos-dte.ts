import type { TipoDte } from '../src/modules/dte/tipos-dte.js';

/* Documentos inventados para las pruebas. No son ejemplos de Hacienda. */

const direccion = {
  departamento: '06',
  municipio: '24',
  distrito: '14',
  complemento: 'Calle de prueba 1',
};
const identificacion = (tipoDte: TipoDte, version: number) => ({
  version,
  ambiente: '00',
  tipoDte,
  numeroControl: `DTE-${tipoDte}-S001P001-000000000000001`,
  codigoGeneracion: '7D9F2C1A-3B4E-4F5A-8B6C-1D2E3F4A5B6C',
  tipoModelo: 1,
  tipoOperacion: 1,
  tipoContingencia: null as number | null,
  motivoContin: null as string | null,
  fecEmi: '2026-12-22',
  horEmi: '10:30:00',
  tipoMoneda: 'USD',
});
const emisor = {
  nit: '06140101001010',
  nrc: '1234567',
  nombre: 'Empresa de prueba',
  codActividad: '45401',
  descActividad: 'Venta de motocicletas',
  nombreComercial: null,
  direccion,
  telefono: '22220000',
  correo: 'prueba@example.com',
};
const establecimiento = { codEstable: 'S001', codPuntoVenta: 'P001' };
const cliente = {
  nrc: '7654321',
  nombre: 'Cliente de prueba',
  codActividad: '10001',
  descActividad: 'Empleados',
  direccion,
  telefono: null,
  correo: 'cliente@example.com',
};
const linea = {
  numItem: 1,
  tipoItem: 1,
  numeroDocumento: null as string | null,
  codigo: null,
  codTributo: null as string | null,
  descripcion: 'Moto de prueba, chasis X1, motor Y1, 2026, roja',
  cantidad: 1,
  uniMedida: 59,
  montoDescu: 0,
  ventaNoSuj: 0,
  ventaExenta: 0,
};
const iva20 = {
  codigo: '20',
  descripcion: 'Impuesto al Valor Agregado 13%',
  valor: 130,
};
const totales = (gravada: number) => ({
  totalNoSuj: 0,
  totalExenta: 0,
  totalGravada: gravada,
  subTotalVentas: gravada,
  totalDescu: 0,
  totalLetras: 'MONTO DE PRUEBA',
  observaciones: null,
});
const descuentos = {
  descuNoSuj: 0,
  descuExenta: 0,
  descuGravada: 0,
  porcentajeDescuento: 0,
};
const pagos = [
  {
    codigo: '01' as string | null,
    montoPago: 1130,
    referencia: null as string | null,
    plazo: null as string | null,
    periodo: null as number | null,
  },
];
const comun = {
  documentoRelacionado: null,
  ventaTercero: null,
  apendice: null,
};

/** Factura de $1,130.00 de contado, IVA incluido. */
export const factura = () =>
  structuredClone({
    ...comun,
    identificacion: identificacion('01', 2),
    emisor: { ...emisor, ...establecimiento },
    receptor: {
      ...cliente,
      nrc: null,
      tipoDocumento: '13' as string | null,
      numDocumento: '012345678' as string | null,
    },
    otrosDocumentos: null,
    cuerpoDocumento: [
      {
        ...linea,
        precioUni: 1130,
        ventaGravada: 1130,
        tributos: null as string[] | null,
        psv: 0,
        noGravado: 0,
        ivaItem: 130,
      },
    ],
    resumen: {
      ...totales(1130),
      ...descuentos,
      tributos: null,
      subTotal: 1130,
      ivaRete: 0,
      montoTotalOperacion: 1130,
      totalNoGravado: 0,
      totalPagar: 1130,
      totalIva: 130,
      saldoFavor: 0,
      condicionOperacion: 1,
      pagos,
      numPagoElectronico: null,
    },
  });

/** Crédito fiscal por la misma venta: $1,000.00 más IVA. */
export const creditoFiscal = () =>
  structuredClone({
    ...comun,
    identificacion: identificacion('03', 4),
    emisor: { ...emisor, ...establecimiento },
    receptor: { ...cliente, nit: '06140202002020', nombreComercial: null },
    otrosDocumentos: null,
    cuerpoDocumento: [
      {
        ...linea,
        precioUni: 1000,
        ventaGravada: 1000,
        tributos: ['20'] as string[] | null,
        psv: 0,
        noGravado: 0,
      },
    ],
    resumen: {
      ...totales(1000),
      ...descuentos,
      tributos: [iva20],
      subTotal: 1000,
      ivaPerci: 0,
      ivaRete: 0,
      montoTotalOperacion: 1130,
      totalNoGravado: 0,
      totalPagar: 1130,
      saldoFavor: 0,
      condicionOperacion: 1,
      pagos,
      numPagoElectronico: null,
    },
  });

export const notaRemision = () =>
  structuredClone({
    ...comun,
    identificacion: identificacion('04', 4),
    emisor: { ...emisor, ...establecimiento },
    receptor: {
      ...cliente,
      tipoDocumento: '36',
      numDocumento: '06140202002020',
      nombreComercial: null,
      bienTitulo: '04',
    },
    cuerpoDocumento: [
      { ...linea, precioUni: 1000, ventaGravada: 1000, tributos: ['20'] },
    ],
    resumen: {
      ...totales(1000),
      ...descuentos,
      tributos: [iva20],
      subTotal: 1000,
      montoTotalOperacion: 1130,
    },
  });

const CITADO = 'A1B2C3D4-0000-4000-8000-000000000001';
/** Nota de crédito (05) o débito (06) por el crédito fiscal completo. */
export const nota = (tipo: '05' | '06') =>
  structuredClone({
    ...comun,
    identificacion: { ...identificacion(tipo, 4), fusion: null },
    documentoRelacionado: [
      {
        tipoDocumento: '03',
        tipoGeneracion: 2,
        numeroDocumento: CITADO,
        fechaEmision: '2026-12-01',
      },
    ],
    emisor,
    receptor: {
      ...cliente,
      tipoDocumento: '36',
      numDocumento: '06140202002020',
      nombreComercial: null,
    },
    cuerpoDocumento: [
      {
        ...linea,
        numeroDocumento: CITADO as string | null,
        precioUni: 1000,
        ventaGravada: 1000,
        tributos: ['20'],
        noGravado: 0,
        ivaPerci: 0,
        totalIva: 0,
        ivaRete: 0,
      },
    ],
    resumen: {
      ...totales(1000),
      tributos: [iva20],
      montoTotalOperacion: 1130,
      ivaPerci: 0,
      totalIva: 0,
      ivaRete: 0,
      totalNoGravado: 0,
      totalPagar: 1130,
      condicionOperacion: 1,
      codigoRetencionMH: null,
      ...(tipo === '06' ? { numPagoElectronico: null } : {}),
    },
  });
