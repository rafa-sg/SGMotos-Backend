export const PERMISOS = [
  'clientes.ver',
  'clientes.editar',
  'motos.ver',
  'planes.ver',
  'cotizaciones.ver',
  'cotizaciones.crear',
  'cotizaciones.eliminar',
  'contratos.ver',
  'contratos.firmar',
  'pagos.ver',
  'pagos.registrar',
] as const;

export type CodigoPermiso = (typeof PERMISOS)[number];
