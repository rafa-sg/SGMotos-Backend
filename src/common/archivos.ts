import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { UnprocessableEntityException } from '@nestjs/common';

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

/**
 * Valida y guarda una foto subida en archivos/<carpeta>. Devuelve la ruta con
 * la que la sirve la API, como /archivos/modelos/3-uuid.webp.
 */
export async function guardarFoto(
  carpeta: string,
  prefijo: string | number,
  archivo: ArchivoSubido | undefined,
  campo = 'foto',
): Promise<string> {
  if (!archivo) {
    throw new UnprocessableEntityException(`Falta el campo ${campo}`);
  }
  if (archivo.size > TAMANO_MAXIMO_FOTO) {
    throw new UnprocessableEntityException('La foto pesa más de 5 MB');
  }
  const extension = extensionDeImagen(archivo.buffer);
  if (!extension) {
    throw new UnprocessableEntityException('La foto debe ser JPG, PNG o WebP');
  }
  const nombre = `${prefijo}-${randomUUID()}.${extension}`;
  const destino = join(carpetaArchivos(), carpeta);
  await mkdir(destino, { recursive: true });
  await writeFile(join(destino, nombre), archivo.buffer);
  return `${RUTA_ARCHIVOS}/${carpeta}/${nombre}`;
}

/**
 * Borra una foto de archivos/<carpeta>. Las de /img/ las sirve el frontend y
 * no se tocan; basename evita salir de la carpeta.
 */
export async function borrarFoto(carpeta: string, ruta: string | null) {
  if (!ruta?.startsWith(`${RUTA_ARCHIVOS}/${carpeta}/`)) return;
  await rm(join(carpetaArchivos(), carpeta, basename(ruta)), { force: true });
}
