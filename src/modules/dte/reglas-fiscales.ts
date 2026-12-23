import { CERO, Decimal, redondear, sumar } from '../../common/dinero.js';
import { valorCatalogo } from './catalogos/catalogos.js';
import type { Problema, TipoDte } from './tipos-dte.js';

/**
 * Reglas del Anexo IV de la Normativa 2.0 que el JSON Schema no revisa. El
 * número entre paréntesis es el del campo en ese anexo.
 *
 * Se llama después de validarSchema: supone que la estructura es correcta.
 */

const HOLGURA = new Decimal('0.01');
const IVA = new Decimal('0.13');
const IVA_INCLUIDO = new Decimal('1.13');

interface Direccion {
  departamento: string;
  municipio: string;
  distrito: string;
}

interface Item {
  numItem: number;
  tipoItem: number;
  numeroDocumento: string | null;
  cantidad: number;
  codTributo: string | null;
  uniMedida: number;
  precioUni: number;
  montoDescu: number;
  ventaNoSuj: number;
  ventaExenta: number;
  ventaGravada: number;
  tributos: string[] | null;
  noGravado?: number;
  ivaItem?: number;
  ivaPerci?: number;
  ivaRete?: number;
}

interface Pago {
  codigo: string | null;
  montoPago: number;
  referencia: string | null;
  plazo: string | null;
  periodo: number | null;
}

interface Documento {
  identificacion: {
    tipoDte: TipoDte;
    numeroControl: string;
    codigoGeneracion: string;
    tipoModelo: number;
    tipoOperacion: number;
    tipoContingencia: number | null;
    motivoContin: string | null;
  };
  documentoRelacionado:
    | {
        tipoDocumento: string;
        tipoGeneracion: number;
        numeroDocumento: string;
      }[]
    | null;
  emisor: { nit: string; codActividad: string; direccion: Direccion };
  receptor: {
    nit?: string;
    tipoDocumento?: string | null;
    numDocumento?: string | null;
    nombre: string | null;
    codActividad?: string | null;
    direccion?: Direccion | null;
    bienTitulo?: string;
  } | null;
  cuerpoDocumento: Item[];
  resumen: {
    totalNoSuj: number;
    totalExenta: number;
    totalGravada: number;
    subTotalVentas: number;
    descuNoSuj?: number;
    descuExenta?: number;
    descuGravada?: number;
    totalDescu: number;
    tributos: { codigo: string; valor: number }[] | null;
    subTotal?: number;
    ivaPerci?: number;
    ivaRete?: number;
    montoTotalOperacion: number;
    totalNoGravado?: number;
    totalPagar?: number;
    totalIva?: number;
    saldoFavor?: number;
    condicionOperacion?: number;
    pagos?: Pago[] | null;
  };
}

const dec = (valor: number | undefined): Decimal => new Decimal(valor ?? 0);

export function validarReglas(
  documento: unknown,
  opciones: {
    /** Desde este monto la Factura identifica al cliente. */
    montoIdentificacion: Decimal;
  },
): Problema[] {
  const doc = documento as Documento;
  const { identificacion: id, resumen } = doc;
  const tipo = id.tipoDte;
  const esNota = tipo === '05' || tipo === '06';
  const problemas: Problema[] = [];
  const falla = (campo: string, mensaje: string) =>
    problemas.push({ campo, mensaje });
  const igual = (campo: string, valor: number | undefined, debe: Decimal) => {
    if (dec(valor).minus(debe).abs().gt(HOLGURA)) {
      falla(
        campo,
        `Es ${dec(valor).toFixed()} y debería ser ${debe.toFixed()}`,
      );
    }
  };
  const catalogo = (
    campo: string,
    numero: string,
    codigo: string | number,
    grupo = '',
  ) => {
    const existe = valorCatalogo(numero, codigo, grupo) !== undefined;
    if (!existe) falla(campo, `${codigo} no está en CAT-${numero}`);
    return existe;
  };

  // --- Identificación (4 a 9) ---
  // El patrón del schema de FE y CCF no termina en $.
  if (
    !new RegExp(`^DTE-${tipo}-[MSBP]\\d{3}P\\d{3}-\\d{15}$`).test(
      id.numeroControl,
    )
  ) {
    falla('identificacion.numeroControl', 'No tiene la forma de Hacienda');
  }
  if (
    !/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/.test(
      id.codigoGeneracion,
    )
  ) {
    falla(
      'identificacion.codigoGeneracion',
      'Debe ser un UUID v4 en mayúsculas',
    );
  }
  const contingencia = id.tipoOperacion === 2;
  if (id.tipoModelo !== id.tipoOperacion) {
    falla(
      'identificacion.tipoModelo',
      'Es 1 en transmisión normal y 2 en contingencia',
    );
  }
  if (contingencia !== (id.tipoContingencia !== null)) {
    falla(
      'identificacion.tipoContingencia',
      'Solo va, y siempre, en contingencia',
    );
  }
  if (
    contingencia
      ? id.tipoContingencia === 5 && !id.motivoContin
      : id.motivoContin !== null
  ) {
    falla(
      'identificacion.motivoContin',
      'Es obligatorio con el tipo 5 y vacío en transmisión normal',
    );
  }

  // --- Documentos relacionados (14, 16 y 80) ---
  const relacionados = doc.documentoRelacionado ?? [];
  const tiposRelacionados = [
    ...new Set(relacionados.map((r) => r.tipoDocumento)),
  ];
  if (tiposRelacionados.length > 1) {
    falla('documentoRelacionado', 'Todos deben ser del mismo tipo');
  }
  // Las notas no ajustan Facturas (01).
  const permitidos = esNota
    ? ['03', '07']
    : tipo === '04'
      ? ['01', '03', '11']
      : null;
  for (const t of tiposRelacionados) {
    if (permitidos && !permitidos.includes(t)) {
      falla(
        'documentoRelacionado.tipoDocumento',
        `Este documento solo puede citar los tipos ${permitidos.join(', ')}`,
      );
    }
  }
  relacionados.forEach((r, i) =>
    catalogo(
      `documentoRelacionado.${i}.tipoGeneracion`,
      '007',
      r.tipoGeneracion,
    ),
  );
  const citados = new Set(relacionados.map((r) => r.numeroDocumento));
  if (citados.size !== relacionados.length) {
    falla('documentoRelacionado', 'Hay un documento repetido');
  }
  const usados = new Set(doc.cuerpoDocumento.map((i) => i.numeroDocumento));
  for (const numero of citados) {
    if (!usados.has(numero)) {
      falla('cuerpoDocumento', `Ningún ítem cita el documento ${numero}`);
    }
  }
  const ajustaRetencion = esNota && tiposRelacionados[0] === '07';

  // --- Emisor y receptor (18 a 50) ---
  const direccion = (campo: string, d: Direccion | null | undefined) => {
    if (!d) return;
    if (!catalogo(`${campo}.departamento`, '012', d.departamento)) return;
    catalogo(`${campo}.municipio`, '013', d.municipio, d.departamento);
    catalogo(`${campo}.distrito`, '008', d.distrito, d.departamento);
  };
  const esNit = (texto: string) => /^(\d{9}|\d{14})$/.test(texto);
  if (!esNit(doc.emisor.nit))
    falla('emisor.nit', 'Lleva 9 o 14 dígitos, sin guiones');
  catalogo('emisor.codActividad', '019', doc.emisor.codActividad);
  direccion('emisor.direccion', doc.emisor.direccion);

  const { receptor } = doc;
  if (receptor) {
    if (receptor.nit !== undefined && !esNit(receptor.nit)) {
      falla('receptor.nit', 'Lleva 9 o 14 dígitos, sin guiones');
    }
    const { tipoDocumento, numDocumento } = receptor;
    if (tipoDocumento) {
      catalogo('receptor.tipoDocumento', '022', tipoDocumento);
      if (esNota && tiposRelacionados[0] === '03' && tipoDocumento !== '36') {
        falla(
          'receptor.tipoDocumento',
          'Al ajustar un crédito fiscal es 36 (NIT)',
        );
      }
      if (tipoDocumento === '13' && !/^\d{9}$/.test(numDocumento ?? '')) {
        falla('receptor.numDocumento', 'El DUI lleva 9 dígitos, sin guion');
      }
      if (tipoDocumento === '36' && !esNit(numDocumento ?? '')) {
        falla(
          'receptor.numDocumento',
          'El NIT lleva 9 o 14 dígitos, sin guiones',
        );
      }
    }
    if (tipoDocumento !== undefined && !tipoDocumento !== !numDocumento) {
      falla('receptor.numDocumento', 'El tipo y el número van juntos');
    }
    if (receptor.codActividad) {
      catalogo('receptor.codActividad', '019', receptor.codActividad);
    }
    direccion('receptor.direccion', receptor.direccion);
    if (receptor.bienTitulo !== undefined) {
      catalogo('receptor.bienTitulo', '025', receptor.bienTitulo);
    }
  }
  if (
    tipo === '01' &&
    dec(resumen.montoTotalOperacion).gte(opciones.montoIdentificacion) &&
    !(receptor?.tipoDocumento && receptor.numDocumento && receptor.nombre)
  ) {
    falla(
      'receptor',
      `Desde $${opciones.montoIdentificacion.toFixed(2)} hay que identificar al cliente`,
    );
  }

  // --- Cuerpo (75 a 102) ---
  const tributosUsados = new Set<string>();
  doc.cuerpoDocumento.forEach((item, i) => {
    const campo = `cuerpoDocumento.${i}`;
    if (item.numItem !== i + 1)
      falla(`${campo}.numItem`, `Debería ser ${i + 1}`);
    catalogo(`${campo}.tipoItem`, '011', item.tipoItem);
    catalogo(`${campo}.uniMedida`, '014', item.uniMedida);
    if (item.numeroDocumento !== null && !citados.has(item.numeroDocumento)) {
      falla(`${campo}.numeroDocumento`, 'No está en documentoRelacionado');
    }

    const esTributo = item.tipoItem === 4;
    if (esTributo !== (item.codTributo !== null)) {
      falla(`${campo}.codTributo`, 'Solo va, y siempre, con el tipo de ítem 4');
    }
    if (item.codTributo) {
      catalogo(`${campo}.codTributo`, '015', item.codTributo, '2');
    }
    const cargo = !dec(item.noGravado).isZero();
    if ((esTributo || cargo) && item.cantidad !== 1) {
      falla(`${campo}.cantidad`, 'En tributos y cargos es 1');
    }
    if ((esTributo || (cargo && !esNota)) && item.uniMedida !== 99) {
      falla(`${campo}.uniMedida`, 'En tributos y cargos es 99');
    }
    if (cargo && item.precioUni !== 0) {
      falla(`${campo}.precioUni`, 'En cargos que no afectan la base es 0');
    }

    const bruto = dec(item.precioUni).times(dec(item.cantidad));
    if (dec(item.montoDescu).gt(bruto)) {
      falla(`${campo}.montoDescu`, 'No puede pasar del monto del ítem');
    }
    const ventas = [item.ventaNoSuj, item.ventaExenta, item.ventaGravada];
    if (ventas.filter((v) => v !== 0).length > 1) {
      falla(campo, 'Una línea es no sujeta, exenta o gravada, solo una');
    }
    // Las notas sobre retenciones llevan las tres ventas en 0 (90 a 92).
    if (ajustaRetencion) {
      if (ventas.some((v) => v !== 0)) {
        falla(campo, 'Al ajustar una retención las ventas van en 0');
      }
    } else {
      igual(
        `${campo}.venta`,
        sumar(ventas.map(dec)).toNumber(),
        bruto.minus(dec(item.montoDescu)),
      );
    }

    const tributos = item.tributos ?? [];
    for (const codigo of tributos) {
      tributosUsados.add(codigo);
      const existe = ['1', '3'].some((s) => valorCatalogo('015', codigo, s));
      if (!existe || codigo === 'C3') {
        falla(`${campo}.tributos`, `El tributo ${codigo} no se usa aquí`);
      }
    }
    if (tipo === '01') {
      if (tributos.includes('20')) {
        falla(`${campo}.tributos`, 'La Factura no detalla el IVA como tributo');
      }
      igual(
        `${campo}.ivaItem`,
        item.ivaItem,
        dec(item.ventaGravada).div(IVA_INCLUIDO).times(IVA).toDecimalPlaces(8),
      );
    } else if (item.ventaGravada > 0 && !tributos.includes('20')) {
      falla(`${campo}.tributos`, 'Una venta gravada lleva el tributo 20 (IVA)');
    }
    if (
      tributos.length > 0 &&
      (cargo || ajustaRetencion || item.ventaGravada === 0)
    ) {
      falla(`${campo}.tributos`, 'Solo llevan tributos las ventas gravadas');
    }
  });

  // --- Resumen (123 a 153) ---
  const total = (leer: (item: Item) => number | undefined) =>
    sumar(doc.cuerpoDocumento.map((i) => dec(leer(i))));
  igual(
    'resumen.totalNoSuj',
    resumen.totalNoSuj,
    redondear(total((i) => i.ventaNoSuj)),
  );
  igual(
    'resumen.totalExenta',
    resumen.totalExenta,
    redondear(total((i) => i.ventaExenta)),
  );
  igual(
    'resumen.totalGravada',
    resumen.totalGravada,
    redondear(total((i) => i.ventaGravada)),
  );
  const ventas = sumar([
    dec(resumen.totalNoSuj),
    dec(resumen.totalExenta),
    dec(resumen.totalGravada),
  ]);
  igual('resumen.subTotalVentas', resumen.subTotalVentas, ventas);

  const globales = [
    ['descuNoSuj', 'totalNoSuj'],
    ['descuExenta', 'totalExenta'],
    ['descuGravada', 'totalGravada'],
  ] as const;
  for (const [descuento, tope] of globales) {
    if (dec(resumen[descuento]).gt(dec(resumen[tope]))) {
      falla(`resumen.${descuento}`, `No puede pasar de ${tope}`);
    }
  }
  const descuentoGlobal = sumar(globales.map(([d]) => dec(resumen[d])));
  igual(
    'resumen.totalDescu',
    resumen.totalDescu,
    redondear(total((i) => i.montoDescu).plus(descuentoGlobal)),
  );
  const subTotal = dec(resumen.subTotalVentas).minus(descuentoGlobal);
  // Las notas de crédito y débito no tienen subTotal.
  if (!esNota) igual('resumen.subTotal', resumen.subTotal, subTotal);

  const detalle = resumen.tributos ?? [];
  const resumidos = new Set(detalle.map((t) => t.codigo));
  if (resumidos.size !== detalle.length) {
    falla('resumen.tributos', 'Cada tributo va una sola vez');
  }
  if (
    resumidos.size !== tributosUsados.size ||
    [...tributosUsados].some((c) => !resumidos.has(c))
  ) {
    falla('resumen.tributos', 'No coinciden con los tributos de los ítems');
  }
  const iva = detalle.find((t) => t.codigo === '20');
  if (iva) {
    const base = total((i) =>
      i.tributos?.includes('20') ? i.ventaGravada : 0,
    );
    igual(
      'resumen.tributos.20',
      iva.valor,
      redondear(base.minus(dec(resumen.descuGravada)).times(IVA)),
    );
  }
  // Al ajustar una retención, el monto es el IVA retenido (150, regla 5).
  igual(
    'resumen.montoTotalOperacion',
    resumen.montoTotalOperacion,
    ajustaRetencion
      ? dec(resumen.ivaRete)
      : // Los tributos de la sección 3 son informativos: no se suman.
        subTotal.plus(
          sumar(
            detalle
              .filter((t) => valorCatalogo('015', t.codigo, '3') === undefined)
              .map((t) => dec(t.valor)),
          ),
        ),
  );

  if (tipo === '01') {
    const incluido = dec(resumen.descuGravada).div(IVA_INCLUIDO).times(IVA);
    igual(
      'resumen.totalIva',
      resumen.totalIva,
      redondear(total((i) => i.ivaItem).minus(incluido)),
    );
  }
  if (esNota) {
    igual(
      'resumen.ivaPerci',
      resumen.ivaPerci,
      redondear(total((i) => i.ivaPerci)),
    );
    igual(
      'resumen.ivaRete',
      resumen.ivaRete,
      redondear(total((i) => i.ivaRete)),
    );
  }
  if (tipo === '04') return problemas;

  igual(
    'resumen.totalNoGravado',
    resumen.totalNoGravado,
    redondear(total((i) => i.noGravado)),
  );
  // La Normativa no explica el total a pagar de una nota sobre retenciones.
  if (!ajustaRetencion) {
    const aPagar = dec(resumen.montoTotalOperacion)
      .plus(dec(resumen.ivaPerci))
      .minus(dec(resumen.ivaRete))
      .plus(dec(resumen.totalNoGravado));
    igual('resumen.totalPagar', resumen.totalPagar, Decimal.max(aPagar, CERO));
  }

  // --- Condición y formas de pago (159 a 164) ---
  const condicion = resumen.condicionOperacion ?? 0;
  catalogo('resumen.condicionOperacion', '016', condicion);
  const saldoFavor = !dec(resumen.saldoFavor).isZero();
  if ((resumen.totalPagar === 0 || saldoFavor) && condicion !== 1) {
    falla(
      'resumen.condicionOperacion',
      'Con total 0 o saldo a favor es 1 (contado)',
    );
  }
  if (esNota) return problemas;

  const pagos = resumen.pagos ?? [];
  if (pagos.length === 0) {
    falla('resumen.pagos', 'Falta la forma de pago o el plazo');
  }
  pagos.forEach((pago, i) => {
    const campo = `resumen.pagos.${i}`;
    if (pago.plazo !== null) catalogo(`${campo}.plazo`, '018', pago.plazo);
    if ((pago.plazo === null) !== (pago.periodo === null)) {
      falla(campo, 'El plazo y el período van juntos');
    }
    if (condicion === 2) {
      // El Manual Funcional pone aquí forma y monto; manda la Normativa.
      if (
        pago.codigo !== null ||
        pago.referencia !== null ||
        pago.montoPago !== 0
      ) {
        falla(
          campo,
          'A crédito no lleva forma de pago ni referencia, y el monto es 0',
        );
      }
      if (pago.plazo === null)
        falla(`${campo}.plazo`, 'Es obligatorio a crédito');
      return;
    }
    if (pago.codigo === null) {
      falla(`${campo}.codigo`, 'Falta la forma de pago');
    } else {
      catalogo(`${campo}.codigo`, '017', pago.codigo);
      if (saldoFavor && pago.codigo !== '99') {
        falla(`${campo}.codigo`, 'Con saldo a favor es 99 (otros)');
      }
    }
  });
  if (condicion !== 2 && pagos.length > 0) {
    igual(
      'resumen.pagos',
      sumar(pagos.map((p) => dec(p.montoPago))).toNumber(),
      dec(resumen.totalPagar),
    );
  }
  return problemas;
}
