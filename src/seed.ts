// Datos inventados para desarrollo. Se puede ejecutar varias veces.
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PERMISOS,
  PERMISOS_VENDEDOR,
  type CodigoPermiso,
} from './common/permisos.js';
import { Prisma, PrismaClient } from './generated/prisma/client.js';
import { ALMACEN } from './seed-almacen.js';
import { sembrarVentas } from './seed-cobros.js';
import { MODELOS_WEB } from './seed-motos.js';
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
  const vendedor = await crearRol('Vendedor', false, PERMISOS_VENDEDOR);

  // Regla G5: ya no hay gerentes ni cajeros. Sus usuarios pasan a vendedores.
  const viejos = await prisma.rol.findMany({
    where: { nombre: { in: ['Gerente', 'Cajero'] } },
  });
  if (viejos.length > 0) {
    const ids = viejos.map((r) => r.id);
    await prisma.usuario.updateMany({
      where: { rolId: { in: ids } },
      data: { rolId: vendedor },
    });
    await prisma.rol.deleteMany({ where: { id: { in: ids } } });
  }

  // Sucursales de la página web. Las fotos /img/... las sirve el frontend.
  const horario = 'Lunes a viernes, 8:00 a 17:30\nSábado, 8:00 a 13:00';
  const reales = [
    {
      antes: 'Sucursal Uno',
      nombre: 'Metapán',
      departamento: 'Santa Ana',
      lat: 14.3320845,
      lon: -89.4422169,
      mapaUrl: 'https://maps.app.goo.gl/qfWE2L9fXQ3bR9sRA',
      correo: 'sgmotosmetapan@gmail.com',
      fotoUrl: '/img/sucursal-metapan.jpg',
    },
    {
      antes: 'Sucursal Dos',
      nombre: 'Nueva Concepción',
      departamento: 'Chalatenango',
      lat: 14.1274064,
      lon: -89.2906384,
      mapaUrl: 'https://maps.app.goo.gl/HbzPYz85RUY2E7Ns5',
      correo: 'sgmotoslanueva@gmail.com',
      fotoUrl: '/img/sucursal-la-nueva.jpg',
    },
    {
      antes: 'Sucursal Tres',
      nombre: 'Agua Caliente',
      departamento: 'Chalatenango',
      lat: 14.1863478,
      lon: -89.2275122,
      mapaUrl: 'https://maps.app.goo.gl/f2ypbgcyuTCNXr2u5',
      correo: 'Motossgaguacaliente@gmail.com',
      fotoUrl: '/img/s0.jpg',
    },
  ];
  const sucursales: number[] = [];
  for (const { antes, ...datos } of reales) {
    // Las de prueba se renombran: conservan sus motos, usuarios y contratos.
    const vieja = await prisma.sucursal.findUnique({
      where: { empresaId_nombre: { empresaId, nombre: antes } },
    });
    const nueva = await prisma.sucursal.findUnique({
      where: { empresaId_nombre: { empresaId, nombre: datos.nombre } },
    });
    if (vieja && !nueva) {
      await prisma.sucursal.update({
        where: { id: vieja.id },
        data: { nombre: datos.nombre },
      });
    }
    const completa = {
      ...datos,
      horario,
      direccion: null,
      telefono: null,
      whatsapp: null,
      visibleEnWeb: true,
      activa: true,
    };
    const s = await prisma.sucursal.upsert({
      where: { empresaId_nombre: { empresaId, nombre: datos.nombre } },
      update: completa,
      create: { empresaId, ...completa },
    });
    sucursales.push(s.id);
  }

  const claveHash = await cifrarClave(clave);
  const usuarios = [
    { usuario: 'admin', nombre: 'Admin de Prueba', rolId: admin },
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

  // Stock de prueba bajo, de 0 a 3, distinto en cada sucursal. Sin precios.
  await prisma.articulo.createMany({
    data: sucursales.flatMap((sucursalId, s) =>
      ALMACEN.map(([categoria, nombre, marca, foto], i) => ({
        empresaId,
        sucursalId,
        categoria,
        nombre,
        marca,
        stock: (i + s) % 4,
        fotoUrl: `/img/almacen/${foto}`,
      })),
    ),
    skipDuplicates: true,
  });

  // Modelos de la web, con su ficha y foto /img/<clave>.webp del frontend.
  // Los modelos de prueba de arriba no salen en la web.
  await prisma.modelo.updateMany({
    where: { empresaId, clave: null },
    data: { visibleEnWeb: false },
  });
  // Precio de contado de las unidades sin precio publicado, según cilindrada.
  const precioDe = (m: (typeof MODELOS_WEB)[number]) =>
    m.precio ??
    (m.categoria === 'Cuatrimoto'
      ? 3199
      : !m.cc || m.cc <= 125
        ? 1299
        : m.cc <= 160
          ? 1799
          : m.cc <= 200
            ? 1999
            : m.cc <= 250
              ? 2699
              : 4599);
  // Prefijo de fabricante para que el chasis tenga forma de VIN.
  const WMI: Record<string, string> = {
    Freedom: 'LF3',
    TVS: 'MD6',
    Honda: 'MLH',
    Katana: 'LKT',
    Dayun: 'LDY',
    UM: 'LUM',
    Zontes: 'LZS',
    Haojue: 'LC6',
    Genesis: 'LGN',
  };
  const motorDe = (cc: number | null) =>
    !cc || cc <= 110
      ? '152FMH'
      : cc <= 125
        ? '156FMI'
        : cc <= 160
          ? '162FMJ'
          : cc <= 200
            ? '163FML'
            : cc <= 250
              ? '167FMM'
              : '172FMM';
  const unidades: Prisma.MotoCreateManyInput[] = [];
  for (const [k, m] of MODELOS_WEB.entries()) {
    const datos = {
      clave: m.clave,
      categoria: m.categoria,
      cc: m.cc,
      precioWeb: m.precio?.toFixed(2) ?? null,
      precioAntes: m.antes?.toFixed(2) ?? null,
      specs: m.specs ?? Prisma.DbNull,
      fotos: [`/img/${m.clave}.webp`],
      visibleEnWeb: true,
    };
    // Si el modelo ya existía sin clave (por ejemplo, cargado desde el panel),
    // se completa en vez de duplicarlo.
    const existente =
      (await prisma.modelo.findUnique({
        where: { empresaId_clave: { empresaId, clave: m.clave } },
      })) ??
      (await prisma.modelo.findFirst({
        where: {
          empresaId,
          marca: { equals: m.marca, mode: 'insensitive' },
          nombre: { equals: m.nombre, mode: 'insensitive' },
        },
      }));
    const modelo = existente
      ? await prisma.modelo.update({ where: { id: existente.id }, data: datos })
      : await prisma.modelo.create({
          data: { empresaId, marca: m.marca, nombre: m.nombre, ...datos },
        });
    m.ex.forEach((cantidad, s) => {
      const sucursalId = sucursales[s % sucursales.length];
      for (let u = 0; u < cantidad; u++) {
        const serie = String(k * 100 + s * 20 + u).padStart(6, '0');
        const anio = u % 2 === 0 ? 2026 : 2025;
        unidades.push({
          empresaId,
          sucursalId,
          modeloId: modelo.id,
          anio,
          precio: precioDe(m).toFixed(2),
          // WMI + descriptor + dígito + año (S 2025, T 2026) + planta + serie.
          chasis: `${WMI[m.marca] ?? 'LXX'}PCKLA4${anio === 2026 ? 'T' : 'S'}1${serie}`,
          motor: `${motorDe(m.cc)}-${anio === 2026 ? 'T' : 'S'}${String(anio).slice(2)}${serie.slice(1)}`,
        });
      }
    });
  }
  await prisma.moto.createMany({ data: unidades, skipDuplicates: true });

  // Las marcas de esos modelos. Las que ya están conservan su logo.
  const conLogo = [...new Set(MODELOS_WEB.map((m) => m.marca.toLowerCase()))];
  await prisma.$executeRaw`
    INSERT INTO marcas (empresa_id, nombre, logo_url)
    SELECT empresa_id, min(marca),
           CASE WHEN lower(marca) = ANY(${conLogo})
             THEN '/img/marcas/' || lower(marca) || '.webp' END
    FROM modelos WHERE empresa_id = ${empresaId}
    GROUP BY empresa_id, lower(marca)
    ON CONFLICT DO NOTHING`;

  // Precio a dos de cada tres artículos; el resto, «Consultar precio».
  const BASE: Record<string, number> = {
    Cocina: 329,
    Lavado: 419,
    Muebles: 279,
    Celulares: 189,
    Hogar: 39,
    Infantil: 49,
    Refrigeración: 579,
  };
  for (const [i, [categoria, nombre, marca]] of ALMACEN.entries()) {
    if (i % 3 === 2) continue;
    await prisma.articulo.updateMany({
      where: { empresaId, categoria, nombre, marca, precio: null },
      data: { precio: ((BASE[categoria] ?? 99) + ((i * 37) % 120)).toFixed(2) },
    });
  }

  const ventas = await sembrarVentas(empresaId, sucursales);
  console.log(
    `Nuevos: ${unidades.length} unidades posibles, ${ventas.clientes} clientes, ${ventas.contratos} contratos`,
  );

  console.log(
    `Datos inventados listos: ${usuarios.map((u) => u.usuario).join(', ')}`,
  );
} finally {
  await prisma.$disconnect();
}
