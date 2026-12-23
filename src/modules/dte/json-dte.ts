import { Decimal } from '../../common/dinero.js';

/** Redondeo del cuerpo del documento: 8 decimales (Normativa 7.2 a). */
export const redondear8 = (valor: Decimal): Decimal =>
  valor.toDecimalPlaces(8, Decimal.ROUND_HALF_UP);

/**
 * Escribe el JSON del documento. Los Decimal salen como números exactos, sin
 * pasar por float; un número con decimales de JavaScript es un error.
 */
export function aJsonDte(valor: unknown): string {
  if (valor instanceof Decimal) {
    if (!valor.isFinite()) throw new Error('Número no válido en el documento');
    return valor.isZero() ? '0' : valor.toFixed();
  }
  if (typeof valor === 'number') {
    if (!Number.isSafeInteger(valor)) {
      throw new Error('Los montos del documento deben ser Decimal');
    }
    return String(valor);
  }
  if (Array.isArray(valor)) return `[${valor.map(aJsonDte).join(',')}]`;
  if (valor && typeof valor === 'object') {
    const campos = Object.entries(valor).map(
      ([clave, v]) => `${JSON.stringify(clave)}:${aJsonDte(v)}`,
    );
    return `{${campos.join(',')}}`;
  }
  if (valor === null || ['string', 'boolean'].includes(typeof valor)) {
    return JSON.stringify(valor);
  }
  throw new Error(`Valor no permitido en el documento: ${typeof valor}`);
}

/** Lee un documento guardado con sus montos como Decimal, sin pasar por float. */
export const leerJsonDte = (texto: string): Record<string, unknown> =>
  JSON.parse(texto, ((_clave: string, valor: unknown, { source }: Fuente) =>
    typeof valor === 'number' ? new Decimal(source!) : valor) as Parameters<
    typeof JSON.parse
  >[1]) as Record<string, unknown>;

/** Tercer argumento del reviver, que TypeScript aún no describe. */
interface Fuente {
  source?: string;
}

/**
 * Archivo DTE o de evento: lo transmitido, más la firma y el sello (Anexo I,
 * 4.1). Se agregan al texto original para no cambiar ni un carácter.
 */
export function archivoFirmado(d: {
  documento: string | null;
  documentoFirmado: string | null;
  selloRecepcion: string | null;
}): Buffer {
  const sello = d.selloRecepcion && `,"selloRecibido":"${d.selloRecepcion}"`;
  return Buffer.from(
    `${d.documento!.slice(0, -1)},"firmaElectronica":${JSON.stringify(d.documentoFirmado)}${sello ?? ''}}`,
  );
}
