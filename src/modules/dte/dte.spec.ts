import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Decimal } from '../../common/dinero.js';
import { leerAmbiente } from './ambiente.js';
import { CATALOGOS, valorCatalogo } from './catalogos/catalogos.js';
import {
  creditoFiscal,
  factura,
  nota,
  notaRemision,
} from '../../../test/ejemplos-dte.js';
import { aJsonDte, redondear8 } from './json-dte.js';
import { validarReglas } from './reglas-fiscales.js';
import { EVENTOS, TIPOS_DTE, type TipoDte } from './tipos-dte.js';
import { validarSchema } from './validar-schema.js';

const montoIdentificacion = new Decimal(25000);
const campos = (doc: unknown) =>
  validarReglas(doc, { montoIdentificacion }).map((p) => p.campo);

const ejemplos: [TipoDte, () => object][] = [
  ['01', factura],
  ['03', creditoFiscal],
  ['04', notaRemision],
  ['05', () => nota('05')],
  ['06', () => nota('06')],
];

describe('ambiente', () => {
  it('usa pruebas si no se pide otra cosa', () => {
    expect(leerAmbiente({})).toBe('00');
    expect(
      leerAmbiente({ DTE_AMBIENTE: '', DTE_PERMITIR_PRODUCCION: '' }),
    ).toBe('00');
  });
  it('exige las dos variables para producción', () => {
    expect(() => leerAmbiente({ DTE_AMBIENTE: '01' })).toThrow();
    expect(() =>
      leerAmbiente({ DTE_AMBIENTE: '01', DTE_PERMITIR_PRODUCCION: 'true' }),
    ).toThrow();
    expect(() => leerAmbiente({ DTE_PERMITIR_PRODUCCION: 'SI' })).toThrow();
    expect(() => leerAmbiente({ DTE_AMBIENTE: 'produccion' })).toThrow();
    expect(
      leerAmbiente({ DTE_AMBIENTE: '01', DTE_PERMITIR_PRODUCCION: 'SI' }),
    ).toBe('01');
  });
});

describe('schemas de Hacienda', () => {
  const copias = join(import.meta.dirname, 'schemas');
  const originales = join(
    import.meta.dirname,
    '../../../docs/hacienda/schemas/svfe-json-schemas',
  );
  it('son copias exactas de los oficiales', () => {
    const rutas = readdirSync(originales, {
      recursive: true,
      encoding: 'utf8',
    });
    const archivos = readdirSync(copias);
    expect(archivos).toHaveLength(8);
    for (const archivo of archivos) {
      const ruta = rutas.find((r) => basename(r) === archivo);
      expect(ruta, archivo).toBeDefined();
      expect(readFileSync(join(copias, archivo))).toEqual(
        readFileSync(join(originales, ruta!)),
      );
    }
  });
  it('la versión de cada tipo es la del schema', () => {
    for (const [tipo, { version, schema }] of Object.entries(TIPOS_DTE)) {
      const s = JSON.parse(
        readFileSync(join(copias, `${schema}.json`), 'utf8'),
      );
      const { properties } = s.properties.identificacion;
      expect(properties.version.const ?? properties.version.enum[0]).toBe(
        version,
      );
      expect(properties.tipoDte.const ?? properties.tipoDte.enum[0]).toBe(tipo);
    }
    for (const { version, schema } of Object.values(EVENTOS)) {
      const s = JSON.parse(
        readFileSync(join(copias, `${schema}.json`), 'utf8'),
      );
      const v = s.properties.identificacion.properties.version;
      expect(v.const ?? v.enum[0]).toBe(version);
      // Un documento vacío no pasa, pero el schema compila.
      expect(validarSchema(schema, {})).not.toHaveLength(0);
    }
  });
  it.each(ejemplos)('el ejemplo %s cumple schema y reglas', (tipo, crear) => {
    const doc = JSON.parse(aJsonDte(crear())) as unknown;
    expect(validarSchema(TIPOS_DTE[tipo].schema, doc)).toEqual([]);
    expect(validarReglas(doc, { montoIdentificacion })).toEqual([]);
  });
  it('señala el campo que falta, el que sobra y la fecha imposible', () => {
    const { apendice: _, ...sinApendice } = factura();
    const doc = {
      ...sinApendice,
      inventado: 1,
      identificacion: { ...factura().identificacion, fecEmi: '2026-02-30' },
    };
    const lista = validarSchema('fe-f-v2', doc).map((p) => p.campo);
    expect(lista).toEqual(
      expect.arrayContaining([
        'apendice',
        'inventado',
        'identificacion.fecEmi',
      ]),
    );
  });
  it('acepta 8 decimales sin errores de float y rechaza 9', () => {
    const doc = creditoFiscal();
    doc.cuerpoDocumento[0].precioUni = 2243.36283186;
    expect(validarSchema('fe-ccf-v4', doc)).toEqual([]);
    doc.cuerpoDocumento[0].precioUni = 1.123456789;
    expect(validarSchema('fe-ccf-v4', doc).map((p) => p.campo)).toEqual([
      'cuerpoDocumento.0.precioUni',
    ]);
  });
});

describe('catálogos', () => {
  it('la migración carga exactamente los del código', () => {
    const sql = readFileSync(
      join(
        import.meta.dirname,
        '../../../prisma/migrations/20261222190100_dte_catalogos/migration.sql',
      ),
      'utf8',
    );
    const texto = (v: string) => `'${v.replaceAll("'", "''")}'`;
    const filas = CATALOGOS.map((f) => `(${f.map(texto).join(', ')})`).join(
      ',\n',
    );
    expect(sql.endsWith(`VALUES\n${filas};\n`)).toBe(true);
  });
  it('tiene los códigos completos y sin repetir', () => {
    const cuenta = (n: string) => CATALOGOS.filter(([c]) => c === n).length;
    expect(cuenta('012')).toBe(15);
    expect(cuenta('013')).toBe(45);
    expect(cuenta('008')).toBe(263);
    expect(cuenta('019')).toBe(771);
    const claves = CATALOGOS.map((f) => f.slice(0, 3).join('|'));
    expect(new Set(claves).size).toBe(claves.length);
  });
  it('distingue el mismo código en dos departamentos', () => {
    expect(valorCatalogo('013', '24', '06')).toBe('SAN SALVADOR SUR');
    expect(valorCatalogo('013', '24', '08')).toBe('LA PAZ CENTRO');
    expect(valorCatalogo('013', '24', '01')).toBeUndefined();
    expect(valorCatalogo('019', '45401')).toBe('Venta de motocicletas');
  });
});

describe('dinero', () => {
  it('redondea como el ejemplo de la Normativa 7.2', () => {
    const r = (v: string) => redondear8(new Decimal(v)).toFixed();
    expect(r('1.123456784')).toBe('1.12345678');
    expect(r('1.123456785')).toBe('1.12345679');
  });
  it('escribe números exactos y rechaza floats', () => {
    expect(
      aJsonDte({
        a: new Decimal('0.00000001'),
        b: [new Decimal('-0')],
        c: null,
      }),
    ).toBe('{"a":0.00000001,"b":[0],"c":null}');
    expect(() => aJsonDte({ a: 0.1 })).toThrow();
    expect(() => aJsonDte({ a: undefined })).toThrow();
    expect(() => aJsonDte(new Decimal(NaN))).toThrow();
  });
});

describe('reglas fiscales', () => {
  it('admite una centésima de holgura y no dos', () => {
    const doc = factura();
    doc.resumen.totalIva = 130.01;
    expect(campos(doc)).toEqual([]);
    doc.resumen.totalIva = 130.02;
    expect(campos(doc)).toEqual(['resumen.totalIva']);
  });
  it('exige identificar al cliente desde el monto configurado', () => {
    const doc = factura();
    doc.receptor.tipoDocumento = null;
    doc.receptor.numDocumento = null;
    expect(campos(doc)).toEqual([]);
    expect(
      validarReglas(doc, { montoIdentificacion: new Decimal(1130) }).map(
        (p) => p.campo,
      ),
    ).toEqual(['receptor']);
  });
  it('a crédito pide plazo y período, sin forma de pago', () => {
    const doc = factura();
    doc.resumen.condicionOperacion = 2;
    expect(campos(doc)).toEqual(['resumen.pagos.0', 'resumen.pagos.0.plazo']);
    doc.resumen.pagos = [
      {
        codigo: null,
        montoPago: 0,
        referencia: null,
        plazo: '02',
        periodo: 24,
      },
    ];
    expect(campos(doc)).toEqual([]);
  });
  it('con prima y saldo, los pagos suman el total', () => {
    const doc = factura();
    doc.resumen.condicionOperacion = 3;
    doc.resumen.pagos = [
      {
        codigo: '01',
        montoPago: 200,
        referencia: null,
        plazo: null,
        periodo: null,
      },
      {
        codigo: '13',
        montoPago: 930,
        referencia: null,
        plazo: '02',
        periodo: 24,
      },
    ];
    expect(campos(doc)).toEqual([]);
    doc.resumen.pagos[1].montoPago = 900;
    expect(campos(doc)).toEqual(['resumen.pagos']);
  });
  it('las notas no ajustan una Factura', () => {
    const doc = nota('05');
    doc.documentoRelacionado[0].tipoDocumento = '01';
    expect(campos(doc)).toContain('documentoRelacionado.tipoDocumento');
  });
  it('cada documento citado aparece en los ítems, y al revés', () => {
    const doc = nota('05');
    doc.cuerpoDocumento[0].numeroDocumento = 'OTRO';
    expect(campos(doc)).toEqual([
      'cuerpoDocumento',
      'cuerpoDocumento.0.numeroDocumento',
    ]);
  });
  it('una venta gravada en crédito fiscal lleva IVA', () => {
    const doc = creditoFiscal();
    doc.cuerpoDocumento[0].tributos = null;
    expect(campos(doc)).toContain('cuerpoDocumento.0.tributos');
  });
  it('resta el descuento global antes del IVA', () => {
    const doc = creditoFiscal();
    doc.resumen.descuGravada = 100;
    doc.resumen.totalDescu = 100;
    doc.resumen.subTotal = 900;
    doc.resumen.tributos[0].valor = 117;
    doc.resumen.montoTotalOperacion = 1017;
    doc.resumen.totalPagar = 1017;
    doc.resumen.pagos[0].montoPago = 1017;
    expect(campos(doc)).toEqual([]);
  });
  it('revisa número de control, UUID, contingencia, DUI y catálogos', () => {
    const doc = factura();
    doc.identificacion.numeroControl += '9';
    doc.identificacion.codigoGeneracion =
      '7D9F2C1A-3B4E-1F5A-8B6C-1D2E3F4A5B6C';
    doc.identificacion.tipoContingencia = 3;
    doc.receptor.numDocumento = '01234567-8';
    doc.emisor.codActividad = '99999';
    doc.emisor.direccion = { ...doc.emisor.direccion, municipio: '13' };
    expect(campos(doc)).toEqual([
      'identificacion.numeroControl',
      'identificacion.codigoGeneracion',
      'identificacion.tipoContingencia',
      'emisor.codActividad',
      'emisor.direccion.municipio',
      'receptor.numDocumento',
    ]);
  });
});
