export const PERMISOS = [
  'clientes.ver',
  'clientes.crear',
  'clientes.editar',
  'motos.ver',
  'motos.editar',
  'planes.ver',
  'planes.editar',
  'cotizaciones.ver',
  'cotizaciones.crear',
  'cotizaciones.eliminar',
  'contratos.ver',
  'contratos.firmar',
  'contratos.anular',
  'pagos.ver',
  'pagos.registrar',
  'pagos.anular',
  'reportes.ver',
] as const;

export type CodigoPermiso = (typeof PERMISOS)[number];

const SOLO_ADMINISTRADOR: readonly CodigoPermiso[] = [
  'motos.editar',
  'planes.editar',
  'cotizaciones.eliminar',
  'contratos.anular',
  'pagos.anular',
];

export const PERMISOS_VENDEDOR = PERMISOS.filter(
  (p) => !SOLO_ADMINISTRADOR.includes(p),
);
