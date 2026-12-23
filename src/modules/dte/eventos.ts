import { CERO, Decimal, redondear, sumar } from '../../common/dinero.js';
import { fechaLocal, horaLocal, sumarMeses } from '../../common/fechas.js';
import type { Ambiente } from './ambiente.js';
import {
  CON_IVA,
  TASA,
  type Emisor,
  type MotivoContingencia,
} from './factura.js';
import { redondear8 } from './json-dte.js';
import { montoEnLetras } from './letras.js';
import { EVENTOS, type TipoDte } from './tipos-dte.js';

/* Eventos de invalidación, contingencia y retorno (Normativa 2.0, regla 13). */

export interface PersonaEvento {
  nombre: string;
  /** CAT-022. */
  tipoDocumento: string;
  documento: string;
}

interface IdentidadEvento {
  ambiente: Ambiente;
  codigoGeneracion: string;
  fecha: string;
  hora: string;
}

/** Quién recibió el documento, como lo dice el documento. */
export interface ReceptorGuardado {
  nit?: string;
  tipoDocumento?: string | null;
  numDocumento?: string | null;
  nombre: string | null;
  telefono: string | null;
  correo: string | null;
}

const datosDelReceptor = (r: ReceptorGuardado | null) => ({
  tipoDocumento: r?.nit ? '36' : (r?.tipoDocumento ?? null),
  numDocumento: r?.nit ?? r?.numDocumento ?? null,
  nombre: r?.nombre ?? null,
  telefono: r?.telefono ?? null,
  correo: r?.correo ?? null,
});

const establecimiento = ({ codEstable, codPuntoVenta }: Emisor) => ({
  codEstableMH: codEstable,
  codEstable: null,
  codPuntoVentaMH: codPuntoVenta,
  codPuntoVenta: null,
});

/**
 * Último día para invalidar (Cuadro 6). La Factura: 3 meses. Lo demás: diez
 * días hábiles del mes siguiente al sello. No descuenta feriados.
 */
export function limiteInvalidacion(
  tipoDte: TipoDte,
  fechaEmision: Date,
  selladoEn: Date,
): Date {
  if (tipoDte === '01') return sumarMeses(fechaEmision, 3);
  const [anio, mes] = fechaLocal(selladoEn).split('-').map(Number);
  const dia = new Date(Date.UTC(anio, mes, 1));
  for (let habiles = 0; ; dia.setUTCDate(dia.getUTCDate() + 1)) {
    if (dia.getUTCDay() % 6 !== 0 && ++habiles === 10) return dia;
  }
}

export function construirInvalidacion(
  d: IdentidadEvento & {
    emisor: Emisor;
    documento: {
      tipoDte: string;
      codigoGeneracion: string;
      selloRecibido: string;
      numeroControl: string;
      fecha: string;
      receptor: ReceptorGuardado | null;
    };
    /** Código del documento que lo sustituye. */
    reemplazo: string | null;
    tipo: number;
    motivo: string;
    responsable: PersonaEvento;
    solicita: PersonaEvento;
  },
) {
  const { documento } = d;
  return {
    identificacion: {
      version: EVENTOS.INVALIDACION.version,
      ambiente: d.ambiente,
      codigoGeneracion: d.codigoGeneracion,
      fecEmi: d.fecha,
      horEmi: d.hora,
      fusion: null,
    },
    emisor: {
      nit: d.emisor.nit,
      nombre: d.emisor.nombre,
      ...establecimiento(d.emisor),
      telefono: d.emisor.telefono,
      correo: d.emisor.correo,
    },
    documento: {
      tipoDte: documento.tipoDte,
      codigoGeneracion: documento.codigoGeneracion,
      selloRecibido: documento.selloRecibido,
      numeroControl: documento.numeroControl,
      fecEmi: documento.fecha,
      codigoGeneracionR: d.reemplazo,
      ...datosDelReceptor(documento.receptor),
    },
    motivo: {
      tipoAnulacion: d.tipo,
      motivoAnulacion: d.motivo,
      nombreResponsable: d.responsable.nombre,
      tipDocResponsable: d.responsable.tipoDocumento,
      numDocResponsable: d.responsable.documento,
      nombreSolicita: d.solicita.nombre,
      tipDocSolicita: d.solicita.tipoDocumento,
      numDocSolicita: d.solicita.documento,
    },
  };
}

export function construirContingencia(
  d: IdentidadEvento & {
    emisor: Emisor;
    /** CAT-009. */
    tipoEstablecimiento: string;
    responsable: PersonaEvento;
    documentos: { tipoDte: string; codigoGeneracion: string }[];
    inicio: Date;
    fin: Date;
    motivo: MotivoContingencia;
  },
) {
  return {
    identificacion: {
      version: EVENTOS.CONTINGENCIA.version,
      ambiente: d.ambiente,
      codigoGeneracion: d.codigoGeneracion,
      fTransmision: d.fecha,
      hTransmision: d.hora,
    },
    emisor: {
      nit: d.emisor.nit,
      nombre: d.emisor.nombre,
      nombreResponsable: d.responsable.nombre,
      tipoDocResponsable: d.responsable.tipoDocumento,
      numeroDocResponsable: d.responsable.documento,
      tipoEstablecimiento: d.tipoEstablecimiento,
      codEstableMH: d.emisor.codEstable,
      codPuntoVentaMH: d.emisor.codPuntoVenta,
      telefono: d.emisor.telefono,
      correo: d.emisor.correo,
    },
    detalleDTE: d.documentos.map((documento, i) => ({
      noItem: i + 1,
      tipoDoc: documento.tipoDte,
      codigoGeneracion: documento.codigoGeneracion,
    })),
    motivo: {
      fInicio: fechaLocal(d.inicio),
      fFin: fechaLocal(d.fin),
      hInicio: horaLocal(d.inicio),
      hFin: horaLocal(d.fin),
      tipoContingencia: d.motivo.tipo,
      motivoContingencia: d.motivo.motivo,
    },
  };
}

/** Retorno sobre una Factura. Los montos llevan IVA, como la Factura. */
export function construirRetorno(
  d: IdentidadEvento & {
    emisor: Emisor;
    factura: {
      codigoGeneracion: string;
      fecha: string;
      receptor: ReceptorGuardado | null;
    };
    lineas: { descripcion: string; monto: Decimal }[];
  },
) {
  const total = redondear(sumar(d.lineas.map((l) => l.monto)));
  const ivas = d.lineas.map((l) =>
    redondear8(l.monto.div(CON_IVA).times(TASA)),
  );
  const receptor = d.factura.receptor && datosDelReceptor(d.factura.receptor);
  return {
    identificacion: {
      version: EVENTOS.RETORNO.version,
      ambiente: d.ambiente,
      tipoModelo: 1,
      tipoOperacion: 1,
      tipoEvento: '18',
      tipoContingencia: null,
      motivoContin: null,
      codigoGeneracion: d.codigoGeneracion,
      fecEmi: d.fecha,
      horEmi: d.hora,
      fusion: null,
      tipoMoneda: 'USD',
    },
    documentoRelacionado: [
      {
        tipoDocumento: '01',
        codigoGeneracion: d.factura.codigoGeneracion,
        fechaEmision: d.factura.fecha,
      },
    ],
    emisor: {
      nit: d.emisor.nit,
      nombre: d.emisor.nombre,
      ...establecimiento(d.emisor),
      // Solo para exportación.
      recintoFiscal: null,
      tipoRegimen: null,
      regimen: null,
      tipoItemExpor: null,
    },
    documento: receptor && { ...receptor, codPais: null, nombrePais: null },
    ventaTercero: null,
    compraTercero: null,
    cuerpoDocumento: d.lineas.map(({ descripcion, monto }, i) => ({
      numItem: i + 1,
      tipoItem: 1,
      codigoGeneracion: d.factura.codigoGeneracion,
      cantidad: 1,
      precioUni: monto,
      descripcion,
      codigo: null,
      uniMedida: 59,
      montoDescu: CERO,
      codTributo: null,
      ventaNoSuj: CERO,
      ventaExenta: CERO,
      ventaGravada: monto,
      compra: CERO,
      tributos: null,
      psv: CERO,
      ivaItem: ivas[i],
      noGravado: CERO,
      seguro: CERO,
      flete: CERO,
      ivaRete: CERO,
      reteRenta: CERO,
    })),
    resumen: {
      totalNoSuj: CERO,
      totalExenta: CERO,
      totalGravada: total,
      totalCompraExcluidos: CERO,
      subTotalVentas: total,
      tributos: null,
      totalSeguro: CERO,
      totalFlete: CERO,
      montoTotalOperacion: total,
      ivaRete: CERO,
      reteRenta: CERO,
      totalNoGravado: CERO,
      totalPagar: total,
      totalLetras: montoEnLetras(total),
      totalNoOnerosas: CERO,
      totalIva: redondear(sumar(ivas)),
      saldoFavor: CERO,
    },
    apendice: null,
  };
}
