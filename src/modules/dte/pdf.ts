import pdfmake from 'pdfmake';
import type { Content, TableCell } from 'pdfmake/interfaces.js';
import { Decimal } from '../../common/dinero.js';
import { valorCatalogo } from './catalogos/catalogos.js';

// Helvetica viene en todos los lectores de PDF y cubre el español.
pdfmake.setFonts({
  Helvetica: { normal: 'Helvetica', bold: 'Helvetica-Bold' },
});
pdfmake.setUrlAccessPolicy(() => false);

interface Persona {
  nit?: string;
  tipoDocumento?: string | null;
  numDocumento?: string | null;
  nrc: string | null;
  nombre: string | null;
  descActividad: string | null;
  nombreComercial?: string | null;
  direccion: {
    departamento: string;
    municipio: string;
    distrito: string;
    complemento: string;
  } | null;
  telefono: string | null;
  correo: string | null;
}

interface Documento {
  identificacion: Record<
    | 'ambiente'
    | 'tipoDte'
    | 'numeroControl'
    | 'codigoGeneracion'
    | 'fecEmi'
    | 'horEmi',
    string
  > & { version: number; tipoModelo: number; tipoOperacion: number };
  emisor: Persona;
  receptor: (Persona & { bienTitulo?: string }) | null;
  documentoRelacionado:
    | {
        tipoDocumento: string;
        numeroDocumento: string;
        fechaEmision: string;
      }[]
    | null;
  cuerpoDocumento: {
    numItem: number;
    cantidad: number;
    uniMedida: number;
    codigo: string | null;
    descripcion: string;
    precioUni: number;
    montoDescu: number;
    numeroDocumento: string | null;
    // Los que siguen solo van en algunos tipos.
    noGravado?: number;
    ivaPerci?: number;
    ivaRete?: number;
    ventaNoSuj: number;
    ventaExenta: number;
    ventaGravada: number;
  }[];
  resumen: Record<
    | 'totalNoSuj'
    | 'totalExenta'
    | 'totalGravada'
    | 'subTotalVentas'
    | 'montoTotalOperacion',
    number
  > &
    Partial<
      Record<
        | 'descuNoSuj'
        | 'descuExenta'
        | 'descuGravada'
        | 'subTotal'
        | 'ivaPerci'
        | 'ivaRete'
        | 'totalNoGravado'
        | 'totalPagar'
        | 'totalIva'
        | 'condicionOperacion',
        number
      >
    > & {
      tributos: { descripcion: string; valor: number }[] | null;
      totalLetras: string | null;
      observaciones: string | null;
      pagos?:
        | {
            codigo: string | null;
            montoPago: number;
            referencia: string | null;
            plazo: string | null;
            periodo: number | null;
          }[]
        | null;
    };
}

/** Al menos dos decimales; más si el dato los tiene. */
const monto = (n: number) => {
  const d = new Decimal(n);
  const [enteros, decimales] = d
    .toFixed(Math.max(2, d.decimalPlaces()))
    .split('.');
  return `$${enteros.replace(/\B(?=(\d{3})+$)/g, ',')}.${decimales}`;
};

/** Consulta pública de Hacienda (Manual Tecnológico, capítulo 5). */
export const urlConsulta = (ambiente: string, codigo: string, fecha: string) =>
  `https://admin.factura.gob.sv/consultaPublica?ambiente=${ambiente}&codGen=${codigo}&fechaEmi=${fecha}`;

const dato = (nombre: string, valor: string | null | undefined): Content => ({
  text: [{ text: `${nombre}: `, bold: true }, valor || '-'],
  margin: [0, 0, 0, 1.5],
});

function direccion(d: Persona['direccion']) {
  if (!d) return null;
  return [
    d.complemento,
    valorCatalogo('008', d.distrito, d.departamento),
    valorCatalogo('013', d.municipio, d.departamento),
    valorCatalogo('012', d.departamento),
  ].join(', ');
}

function persona(titulo: string, p: Documento['receptor']): Content {
  const tipo = p?.tipoDocumento && valorCatalogo('022', p.tipoDocumento);
  return {
    stack: [
      { text: titulo, bold: true, fontSize: 9, margin: [0, 0, 0, 3] },
      dato('Nombre', p?.nombre),
      p?.nit
        ? dato('NIT', p.nit)
        : dato(tipo || 'Documento de identificación', p?.numDocumento),
      dato('NRC', p?.nrc),
      dato('Actividad económica', p?.descActividad),
      dato('Dirección', direccion(p?.direccion ?? null)),
      dato('Teléfono', p?.telefono),
      dato('Correo electrónico', p?.correo),
      // La Factura no lo pide al receptor.
      ...(p?.nombreComercial !== undefined
        ? [dato('Nombre comercial', p.nombreComercial)]
        : []),
      ...(p?.bienTitulo
        ? [
            dato(
              'Bienes remitidos a título de',
              valorCatalogo('025', p.bienTitulo),
            ),
          ]
        : []),
    ],
  };
}

const AVISO_PRUEBA =
  'DOCUMENTO DE PRUEBA: CARECE DE VALOR LEGAL. Generado en ambiente para pruebas.';

const aviso = (text: string): Content => ({
  text,
  bold: true,
  color: '#b00020',
  alignment: 'center',
  margin: [0, 0, 0, 6],
});

/** Representación gráfica del Evento de Invalidación (Manual Funcional). */
export async function pdfInvalidacion(texto: string, sello: string) {
  const { identificacion, emisor, documento, motivo } = JSON.parse(
    texto,
  ) as Record<
    'identificacion' | 'emisor' | 'documento' | 'motivo',
    Record<string, string | null>
  >;
  const prueba = identificacion.ambiente !== '01';
  const seccion = (titulo: string, datos: [string, string | null][]) => ({
    stack: [
      {
        text: titulo,
        bold: true,
        fontSize: 9,
        margin: [0, 0, 0, 3] as [number, number, number, number],
      },
      ...datos.map(([nombre, valor]) => dato(nombre, valor)),
    ],
    margin: [0, 8, 0, 0] as [number, number, number, number],
  });
  const deIdentidad = (codigo: string | null) =>
    codigo && (valorCatalogo('022', codigo) ?? null);
  return pdfmake
    .createPdf({
      info: { title: identificacion.codigoGeneracion! },
      pageSize: 'LETTER',
      pageMargins: [40, 40, 40, 40],
      defaultStyle: { font: 'Helvetica', fontSize: 8.5 },
      ...(prueba && {
        watermark: { text: 'SIN VALOR LEGAL', opacity: 0.12, bold: true },
      }),
      content: [
        ...(prueba ? [aviso(AVISO_PRUEBA)] : []),
        { text: 'EVENTO DE INVALIDACIÓN', bold: true, fontSize: 14 },
        seccion('IDENTIFICACIÓN', [
          ['Código de generación', identificacion.codigoGeneracion],
          [
            'Fecha y hora del evento',
            `${identificacion.fecEmi} ${identificacion.horEmi}`,
          ],
          ['Sello de recepción', sello],
          ['Versión', String(identificacion.version)],
        ]),
        {
          columnGap: 16,
          columns: [
            seccion('EMISOR', [
              ['Nombre', emisor.nombre],
              ['NIT', emisor.nit],
              ['Teléfono', emisor.telefono],
              ['Correo electrónico', emisor.correo],
            ]),
            seccion('RECEPTOR', [
              ['Nombre', documento.nombre],
              ['Tipo de documento', deIdentidad(documento.tipoDocumento)],
              ['Número de documento', documento.numDocumento],
              ['Correo electrónico', documento.correo],
            ]),
          ],
        },
        seccion('DOCUMENTO INVALIDADO', [
          ['Tipo', valorCatalogo('002', documento.tipoDte!) ?? null],
          ['Código de generación', documento.codigoGeneracion],
          ['Sello de recepción', documento.selloRecibido],
          ['Número de control', documento.numeroControl],
          ['Fecha de generación', documento.fecEmi],
          [
            'Código de generación que reemplaza al invalidado',
            documento.codigoGeneracionR,
          ],
        ]),
        seccion('MOTIVO DE LA INVALIDACIÓN', [
          ['Tipo', valorCatalogo('024', motivo.tipoAnulacion!) ?? null],
          ['Motivo', motivo.motivoAnulacion],
          ['Realiza el evento', motivo.nombreResponsable],
          [
            'Documento de quien lo realiza',
            `${deIdentidad(motivo.tipDocResponsable)} ${motivo.numDocResponsable}`,
          ],
          ['Solicita el evento', motivo.nombreSolicita],
          [
            'Documento de quien lo solicita',
            `${deIdentidad(motivo.tipDocSolicita)} ${motivo.numDocSolicita}`,
          ],
        ]),
      ],
    })
    .getBuffer();
}

/**
 * Representación gráfica del documento, con los nombres de campo del Anexo II.
 * Todo sale del documento transmitido, para que diga exactamente lo mismo.
 */
export async function pdfDte(
  documento: string,
  /** Vacío en un documento transitorio, emitido en contingencia. */
  sello: string | null,
  invalidado = false,
) {
  const {
    identificacion,
    emisor,
    receptor,
    documentoRelacionado,
    cuerpoDocumento,
    resumen,
  } = JSON.parse(documento) as Documento;
  const { tipoDte } = identificacion;
  const esNota = tipoDte === '05' || tipoDte === '06';
  const prueba = identificacion.ambiente !== '01';
  const conCargos = tipoDte !== '04';
  const numero = (n: number | undefined): TableCell => ({
    text: monto(n ?? 0),
    alignment: 'right',
  });
  type Columna = [
    titulo: string,
    ancho: number | '*',
    celda: (i: Documento['cuerpoDocumento'][number]) => TableCell,
  ];
  const deNota: Columna[] = [
    ['N° de doc. relacionado', 84, (i) => i.numeroDocumento ?? '-'],
    ['IVA percibido', 38, (i) => numero(i.ivaPerci)],
    ['IVA retenido', 38, (i) => numero(i.ivaRete)],
  ];
  const cargos: Columna = [
    'Otros montos no afectos',
    40,
    (i) => numero(i.noGravado),
  ];
  const columnas: Columna[] = [
    ['N°', 12, (i) => String(i.numItem)],
    ...(esNota ? deNota : []),
    ['Cantidad', 34, (i) => String(i.cantidad)],
    ['Unidad', 30, (i) => valorCatalogo('014', i.uniMedida) ?? ''],
    ['Código', 30, (i) => i.codigo ?? '-'],
    ['Descripción', '*', (i) => i.descripcion],
    ['Precio unitario', 58, (i) => numero(i.precioUni)],
    ['Descuento por ítem', 44, (i) => numero(i.montoDescu)],
    ...(conCargos ? [cargos] : []),
    ['Ventas no sujetas', 38, (i) => numero(i.ventaNoSuj)],
    ['Ventas exentas', 38, (i) => numero(i.ventaExenta)],
    ['Ventas gravadas', 58, (i) => numero(i.ventaGravada)],
  ];
  // Un campo que el tipo de documento no tiene no se imprime.
  const totales = [
    ['Total de operaciones no sujetas', resumen.totalNoSuj],
    ['Total de operaciones exentas', resumen.totalExenta],
    ['Total de operaciones gravadas', resumen.totalGravada],
    ['Suma de operaciones', resumen.subTotalVentas],
    ['Descuento global a ventas no sujetas', resumen.descuNoSuj],
    ['Descuento global a ventas exentas', resumen.descuExenta],
    ['Descuento global a ventas gravadas', resumen.descuGravada],
    ...(resumen.tributos ?? []).map((t) => [t.descripcion, t.valor]),
    ['Sub-total', resumen.subTotal],
    ['IVA percibido', resumen.ivaPerci],
    ['IVA retenido', resumen.ivaRete],
    ['Monto total de la operación', resumen.montoTotalOperacion],
    ['Total otros montos no afectos', resumen.totalNoGravado],
    ['Total a pagar', resumen.totalPagar],
    ['IVA 13% incluido', tipoDte === '01' ? resumen.totalIva : undefined],
  ].filter((t): t is [string, number] => t[1] !== undefined);
  const avisos = [
    ...(prueba ? [AVISO_PRUEBA] : []),
    ...(invalidado ? ['DOCUMENTO INVALIDADO'] : []),
    ...(sello
      ? []
      : ['DOCUMENTO TRANSITORIO: emitido en contingencia, sin sello todavía.']),
  ];

  return pdfmake
    .createPdf({
      info: { title: identificacion.codigoGeneracion },
      pageSize: 'LETTER',
      // Las notas llevan tres columnas más.
      pageOrientation: esNota ? 'landscape' : 'portrait',
      pageMargins: [30, 30, 30, 40],
      defaultStyle: { font: 'Helvetica', fontSize: 7.5 },
      ...((prueba || invalidado) && {
        watermark: {
          text: invalidado ? 'INVALIDADO' : 'SIN VALOR LEGAL',
          opacity: 0.12,
          bold: true,
        },
      }),
      footer: (pagina, paginas) => ({
        text: `${prueba ? `${AVISO_PRUEBA}  ·  ` : ''}Página ${pagina} de ${paginas}`,
        alignment: 'center',
        fontSize: 7,
        margin: [30, 10],
      }),
      content: [
        ...avisos.map(aviso),
        {
          columns: [
            {
              width: '*',
              stack: [
                {
                  text: 'DOCUMENTO TRIBUTARIO ELECTRÓNICO',
                  bold: true,
                  fontSize: 11,
                },
                {
                  text: valorCatalogo('002', tipoDte)!.toUpperCase(),
                  bold: true,
                  fontSize: 14,
                  margin: [0, 2, 0, 6],
                },
                dato('Código de generación', identificacion.codigoGeneracion),
                dato('Número de control', identificacion.numeroControl),
                dato('Sello de recepción', sello ?? 'Pendiente'),
                dato(
                  'Modelo de facturación',
                  valorCatalogo('003', identificacion.tipoModelo),
                ),
                dato(
                  'Tipo de transmisión',
                  valorCatalogo('004', identificacion.tipoOperacion),
                ),
                dato(
                  'Fecha y hora de generación',
                  `${identificacion.fecEmi} ${identificacion.horEmi}`,
                ),
                dato('Versión', String(identificacion.version)),
              ],
            },
            {
              width: 100,
              qr: urlConsulta(
                identificacion.ambiente,
                identificacion.codigoGeneracion,
                identificacion.fecEmi,
              ),
              fit: 100,
            },
          ],
        },
        {
          columns: [persona('EMISOR', emisor), persona('RECEPTOR', receptor)],
          columnGap: 16,
          margin: [0, 10],
        },
        ...(documentoRelacionado ?? []).map((r): Content => ({
          text: [
            { text: 'Documento relacionado: ', bold: true },
            `${valorCatalogo('002', r.tipoDocumento)} · ${r.numeroDocumento} · ${r.fechaEmision}`,
          ],
          margin: [0, 0, 0, 6],
        })),
        {
          table: {
            headerRows: 1,
            widths: columnas.map(([, ancho]) => ancho),
            body: [
              columnas.map(([text]) => ({
                text,
                bold: true,
                fillColor: '#eeeeee',
              })),
              ...cuerpoDocumento.map((i) =>
                columnas.map(([, , celda]) => celda(i)),
              ),
            ],
          },
          // Con el margen normal, once columnas no caben en la hoja.
          layout: {
            hLineWidth: (i) => (i === 1 ? 1 : 0.5),
            vLineWidth: () => 0,
            hLineColor: () => '#aaaaaa',
            paddingLeft: () => 2,
            paddingRight: () => 2,
          },
          fontSize: 7,
        },
        {
          margin: [0, 10, 0, 0],
          columnGap: 16,
          columns: [
            {
              width: '*',
              stack: [
                dato('Valor en letras', resumen.totalLetras),
                ...(resumen.condicionOperacion === undefined
                  ? []
                  : [
                      dato(
                        'Condición de la operación',
                        valorCatalogo('016', resumen.condicionOperacion),
                      ),
                    ]),
                ...(resumen.pagos ?? []).map((p) =>
                  dato(
                    'Forma de pago',
                    [
                      p.codigo && valorCatalogo('017', p.codigo),
                      monto(p.montoPago),
                      p.referencia && `ref. ${p.referencia}`,
                      p.plazo &&
                        `plazo: ${p.periodo} ${valorCatalogo('018', p.plazo)}`,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  ),
                ),
                dato('Observaciones', resumen.observaciones),
              ],
            },
            {
              width: 230,
              table: {
                widths: ['*', 'auto'],
                body: totales.map(([nombre, valor]) => {
                  const bold = nombre === 'Total a pagar';
                  return [
                    { text: nombre, bold },
                    { text: monto(valor), bold, alignment: 'right' },
                  ];
                }),
              },
              layout: 'lightHorizontalLines',
            },
          ],
        },
      ],
    })
    .getBuffer();
}
