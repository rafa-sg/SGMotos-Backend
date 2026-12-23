import type { Prisma } from '../../generated/prisma/client.js';
import type { Ambiente } from './ambiente.js';
import type { TipoDte } from './tipos-dte.js';

/**
 * Asigna el siguiente número de control. El correlativo es de la sucursal y
 * lo comparten sus cajas y tipos de documento (Normativa 7.1.2); vuelve a 1
 * cada año.
 *
 * La fila queda bloqueada hasta que termina la transacción: otra caja espera
 * su turno, y si algo falla el número no se pierde.
 */
export async function siguienteNumeroControl(
  tx: Prisma.TransactionClient,
  datos: {
    tipoDte: TipoDte;
    ambiente: Ambiente;
    /** Año de la fecha de emisión en El Salvador. */
    anio: number;
    sucursalId: number;
    codigoSucursal: string;
    codigoPuntoVenta: string;
  },
): Promise<string> {
  const { tipoDte, ambiente, anio, sucursalId } = datos;
  const seccion = `${datos.codigoSucursal}${datos.codigoPuntoVenta}`;
  if (!/^[MSBP]\d{3}P\d{3}$/.test(seccion)) {
    throw new Error('Faltan los códigos de Hacienda de la sucursal o la caja');
  }
  const [{ ultimo }] = await tx.$queryRaw<[{ ultimo: bigint }]>`
    INSERT INTO "dte_correlativos" ("sucursal_id", "ambiente", "anio", "ultimo")
    VALUES (${sucursalId}, ${ambiente}, ${anio}, 1)
    ON CONFLICT ("sucursal_id", "ambiente", "anio")
    DO UPDATE SET "ultimo" = "dte_correlativos"."ultimo" + 1
    RETURNING "ultimo"`;
  return `DTE-${tipoDte}-${seccion}-${String(ultimo).padStart(15, '0')}`;
}
