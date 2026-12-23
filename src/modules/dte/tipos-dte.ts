/** Documentos y eventos de este módulo, con la versión y el schema de Hacienda. */
export const TIPOS_DTE = {
  '01': { nombre: 'Factura', version: 2, schema: 'fe-f-v2' },
  '03': { nombre: 'Crédito fiscal', version: 4, schema: 'fe-ccf-v4' },
  '04': { nombre: 'Nota de remisión', version: 4, schema: 'fe-nr-v4' },
  '05': { nombre: 'Nota de crédito', version: 4, schema: 'fe-nc-v4' },
  '06': { nombre: 'Nota de débito', version: 4, schema: 'fe-nd-v4' },
} as const;
export type TipoDte = keyof typeof TIPOS_DTE;

export const EVENTOS = {
  INVALIDACION: { version: 3, schema: 'invalidacion-schema-v3' },
  CONTINGENCIA: { version: 4, schema: 'contingencia-schema-v4' },
  RETORNO: { version: 1, schema: 'fe-eret-v1' },
} as const;

export type NombreSchema =
  | (typeof TIPOS_DTE)[TipoDte]['schema']
  | (typeof EVENTOS)[keyof typeof EVENTOS]['schema'];

/** Lo que impide enviar un documento. */
export interface Problema {
  /** Ruta dentro del JSON, como "resumen.totalPagar". */
  campo: string;
  mensaje: string;
}
