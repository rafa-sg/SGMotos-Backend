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

const sin = (
  permisos: readonly CodigoPermiso[],
  ...quitar: CodigoPermiso[]
): readonly CodigoPermiso[] => permisos.filter((p) => !quitar.includes(p));

// El administrador tiene todos. Los demás solo ven su sucursal.
export const PERMISOS_GERENTE = sin(
  PERMISOS,
  'planes.editar',
  'contratos.anular',
  'pagos.anular',
);

export const PERMISOS_VENDEDOR = sin(
  PERMISOS_GERENTE,
  'motos.editar',
  'cotizaciones.eliminar',
);

export const PERMISOS_CAJERO: readonly CodigoPermiso[] = [
  'clientes.ver',
  'contratos.ver',
  'pagos.ver',
  'pagos.registrar',
];
