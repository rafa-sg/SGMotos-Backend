import { aTexto, sumar, type Decimal } from '../../common/dinero.js';

export interface FilaReporte<Campo extends string, Detalle> {
  sucursal: { id: number; nombre: string };
  montos: Record<Campo, Decimal>;
  detalle: Detalle;
}

/**
 * Totales, subtotales por sucursal y detalle, todos desde las mismas filas
 * para que siempre cuadren.
 */
export function armarReporte<Campo extends string, Detalle>(
  campos: readonly Campo[],
  filas: FilaReporte<Campo, Detalle>[],
) {
  const aTextos = (valorDe: (campo: Campo) => Decimal) =>
    Object.fromEntries(
      campos.map((campo) => [campo, aTexto(valorDe(campo))]),
    ) as Record<Campo, string>;
  const totalizar = (grupo: FilaReporte<Campo, Detalle>[]) => ({
    cantidad: grupo.length,
    ...aTextos((campo) => sumar(grupo.map((f) => f.montos[campo]))),
  });

  const grupos = new Map<number, FilaReporte<Campo, Detalle>[]>();
  for (const fila of filas) {
    const grupo = grupos.get(fila.sucursal.id);
    if (grupo) grupo.push(fila);
    else grupos.set(fila.sucursal.id, [fila]);
  }

  return {
    total: totalizar(filas),
    porSucursal: [...grupos]
      .sort(([a], [b]) => a - b)
      .map(([sucursalId, grupo]) => ({
        sucursalId,
        sucursal: grupo[0].sucursal.nombre,
        ...totalizar(grupo),
      })),
    detalle: filas.map((f) => ({
      ...f.detalle,
      sucursal: f.sucursal.nombre,
      ...aTextos((campo) => f.montos[campo]),
    })),
  };
}
