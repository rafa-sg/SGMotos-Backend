import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { UnprocessableEntityException } from '@nestjs/common';

/** [catálogo, grupo, código, valor], igual que la tabla catalogos_mh. */
export type FilaCatalogo = [string, string, string, string];

export const CATALOGOS = JSON.parse(
  readFileSync(join(import.meta.dirname, 'catalogos.json'), 'utf8'),
) as FilaCatalogo[];

const indice = new Map(
  CATALOGOS.map(([catalogo, grupo, codigo, valor]) => [
    `${catalogo}|${grupo}|${codigo}`,
    valor,
  ]),
);

/**
 * Nombre de un código, o undefined si no existe. El grupo es el departamento
 * en municipios ("013") y distritos ("008"), y la sección en tributos ("015").
 */
export const valorCatalogo = (
  catalogo: string,
  codigo: string | number,
  grupo = '',
): string | undefined => indice.get(`${catalogo}|${grupo}|${codigo}`);

/** Para validar lo que escribe una persona. */
export function exigirCodigo(catalogo: string, codigo: string, grupo = '') {
  if (valorCatalogo(catalogo, codigo, grupo) === undefined) {
    throw new UnprocessableEntityException(
      `${codigo} no está en CAT-${catalogo}`,
    );
  }
}
