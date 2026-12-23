import { StreamableFile } from '@nestjs/common';

/** Archivo para descargar. */
export const archivo = (
  { nombre, contenido }: { nombre: string; contenido: Buffer },
  type: string,
) =>
  new StreamableFile(contenido, {
    type,
    disposition: `attachment; filename="${nombre}"`,
  });
