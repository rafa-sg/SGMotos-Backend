// Datos inventados para desarrollo. Se puede ejecutar varias veces.
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PERMISOS,
  PERMISOS_CAJERO,
  PERMISOS_GERENTE,
  PERMISOS_VENDEDOR,
  type CodigoPermiso,
} from './common/permisos.js';
import { PrismaClient } from './generated/prisma/client.js';
import { cifrarClave } from './modules/auth/clave.js';

if (existsSync('.env')) process.loadEnvFile('.env');
if (process.env.NODE_ENV === 'production') {
  throw new Error('Los datos inventados no se cargan en producción');
}
const clave = process.env.SEED_CLAVE;
if (!clave) throw new Error('Falta SEED_CLAVE en .env');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function crearRol(
  nombre: string,
  todasLasSucursales: boolean,
  permisos: readonly CodigoPermiso[],
) {
  const rol = await prisma.rol.upsert({
    where: { nombre },
    update: { todasLasSucursales },
    create: { nombre, todasLasSucursales },
  });
  await prisma.rolPermiso.deleteMany({ where: { rolId: rol.id } });
  await prisma.rolPermiso.createMany({
    data: permisos.map((permisoCodigo) => ({ rolId: rol.id, permisoCodigo })),
  });
  return rol.id;
}

try {
  await prisma.permiso.createMany({
    data: PERMISOS.map((codigo) => ({ codigo })),
    skipDuplicates: true,
  });
  const { id: empresaId } = await prisma.empresa.upsert({
    where: { nombre: 'SGMotos' },
    update: {},
    create: { nombre: 'SGMotos', configuracion: { create: {} } },
  });
  const admin = await crearRol('Administrador', true, PERMISOS);
  const gerente = await crearRol('Gerente', false, PERMISOS_GERENTE);
  const vendedor = await crearRol('Vendedor', false, PERMISOS_VENDEDOR);
  const cajero = await crearRol('Cajero', false, PERMISOS_CAJERO);

  const sucursales: number[] = [];
  for (const nombre of ['Sucursal Uno', 'Sucursal Dos', 'Sucursal Tres']) {
    const s = await prisma.sucursal.upsert({
      where: { empresaId_nombre: { empresaId, nombre } },
      update: {},
      create: { empresaId, nombre, direccion: 'Dirección inventada' },
    });
    sucursales.push(s.id);
  }

  const claveHash = await cifrarClave(clave);
  const usuarios = [
    { usuario: 'admin', nombre: 'Admin de Prueba', rolId: admin },
    {
      usuario: 'gerente1',
      nombre: 'Gerente de Prueba',
      rolId: gerente,
      sucursalId: sucursales[0],
    },
    {
      usuario: 'cajero1',
      nombre: 'Cajero de Prueba',
      rolId: cajero,
      sucursalId: sucursales[0],
    },
    ...sucursales.map((sucursalId, i) => ({
      usuario: `vendedor${i + 1}`,
      nombre: `Vendedor de Prueba ${i + 1}`,
      rolId: vendedor,
      sucursalId,
    })),
  ];
  for (const u of usuarios) {
    await prisma.usuario.upsert({
      where: { usuario: u.usuario },
      update: { claveHash },
      create: { ...u, empresaId, claveHash },
    });
  }

  // Tasa, mora y gastos son los que muestra el sistema anterior.
  // La prima mínima es INVENTADA: falta confirmarla.
  const comun = {
    primaMinimaPorcentaje: '10',
    moraPorcentaje: '5',
    gastosAdministrativos: '35',
  } as const;
  for (const plan of [
    { nombre: 'Sin intereses', plazoMinimo: 3, plazoMaximo: 3, tasa: '0' },
    { nombre: 'Crédito', plazoMinimo: 4, plazoMaximo: 24, tasa: '3' },
  ]) {
    await prisma.plan.upsert({
      where: { empresaId_nombre: { empresaId, nombre: plan.nombre } },
      update: {},
      create: { ...plan, ...comun, empresaId },
    });
  }

  await prisma.perfil.createMany({
    data: [
      { empresaId, nombre: 'Buen historial', tasa: '3' },
      { empresaId, nombre: 'Más riesgo', tasa: '4' },
    ],
    skipDuplicates: true,
  });

  const modelos = [
    ['Marca A', 'Urbana 125', '1450.00'],
    ['Marca A', 'Deportiva 200', '2895.50'],
    ['Marca B', 'Trabajo 150', '1799.99'],
    ['Marca B', 'Scooter 110', '1275.00'],
  ];
  await prisma.modelo.createMany({
    data: modelos.map(([marca, nombre]) => ({ empresaId, marca, nombre })),
    skipDuplicates: true,
  });
  const guardados = await prisma.modelo.findMany({ where: { empresaId } });
  const idDe = (marca: string, nombre: string) =>
    guardados.find((m) => m.marca === marca && m.nombre === nombre)!.id;
  await prisma.moto.createMany({
    data: sucursales.flatMap((sucursalId, s) =>
      modelos.map(([marca, modelo, precio], m) => ({
        empresaId,
        sucursalId,
        modeloId: idDe(marca, modelo),
        precio,
        anio: 2027,
        chasis: `PRUEBA-CH-${s + 1}${m + 1}`,
        motor: `PRUEBA-MO-${s + 1}${m + 1}`,
      })),
    ),
    skipDuplicates: true,
  });

  await prisma.cliente.createMany({
    data: sucursales.map((sucursalId, i) => ({
      empresaId,
      sucursalId,
      nombre: `Cliente Inventado ${i + 1}`,
      dui: `0000000${i + 1}-0`,
      celular: `7000-000${i + 1}`,
      direccionCasa: 'Dirección inventada',
    })),
    skipDuplicates: true,
  });

  console.log(
    `Datos inventados listos: ${usuarios.map((u) => u.usuario).join(', ')}`,
  );
} finally {
  await prisma.$disconnect();
}
