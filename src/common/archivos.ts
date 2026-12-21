import { join, resolve } from 'node:path';

/** Carpeta de los archivos subidos. Entra en las copias de seguridad. */
export const carpetaArchivos = (): string =>
  resolve(process.env.ARCHIVOS_DIR ?? join(process.cwd(), 'archivos'));

/** Prefijo con el que la API sirve esa carpeta. */
export const RUTA_ARCHIVOS = '/archivos';

export const TAMANO_MAXIMO_FOTO = 5 * 1024 * 1024;

/** Lo que entrega el FileInterceptor de Nest. */
export interface ArchivoSubido {
  buffer: Buffer;
  size: number;
}

/**
 * Tipo de imagen según sus primeros bytes, no según el nombre ni el tipo que
 * declara el navegador.
 */
export function extensionDeImagen(
  buffer: Buffer,
): 'jpg' | 'png' | 'webp' | null {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'jpg';
  }
  if (
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}
