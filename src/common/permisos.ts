export const PERMISOS = [
  'clientes.ver',
  'clientes.crear',
  'clientes.editar',
  'motos.ver',
  'motos.editar',
  'articulos.ver',
  'articulos.editar',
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
  'usuarios.administrar',
  'sucursales.editar',
  'caja.cerrar',
  'facturas.ver',
  'facturas.crear',
  'facturas.invalidar',
] as const;

export type CodigoPermiso = (typeof PERMISOS)[number];

// Regla G5: el administrador tiene todos y ve todas las sucursales.
// El vendedor solo ve la suya.
export const PERMISOS_VENDEDOR: readonly CodigoPermiso[] = [
  'clientes.ver',
  'clientes.crear',
  'clientes.editar',
  'motos.ver',
  'articulos.ver',
  'planes.ver',
  'cotizaciones.ver',
  'cotizaciones.crear',
  'contratos.ver',
  'contratos.firmar',
  'pagos.ver',
  'pagos.registrar',
  'reportes.ver',
];
