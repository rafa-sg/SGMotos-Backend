import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  PERMISOS,
  PERMISOS_VENDEDOR,
  type CodigoPermiso,
} from '../src/common/permisos.js';
import { aTexto } from '../src/common/dinero.js';
import {
  fechaATexto,
  hoy,
  sumarDias,
  sumarMeses,
} from '../src/common/fechas.js';
import { configurarApp } from '../src/configurar-app.js';
import { cifrarClave } from '../src/modules/auth/clave.js';
import type { UsuarioDetalle } from '../src/modules/usuarios/usuarios.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const CLAVE = 'clave-solo-de-prueba';
// Las fotos de las pruebas no van a la carpeta real.
process.env.ARCHIVOS_DIR = mkdtempSync(join(tmpdir(), 'sgmotos-'));

let app: INestApplication<App>;
let prisma: PrismaService;
let empresaId: number;
let rolAdmin: number, rolVendedor: number;
let sucursales: number[];
const corrida = randomUUID().slice(0, 8);
type Agente = ReturnType<typeof request.agent>;
let admin: Agente, vendedor: Agente;

const nombre = (base: string) => `${base}-${corrida}`;

async function entrar(usuario: string, clave = CLAVE, esperado = 200) {
  const agente = request.agent(app.getHttpServer());
  await agente.post('/auth/login').send({ usuario, clave }).expect(esperado);
  return agente;
}

beforeAll(async () => {
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = modulo.createNestApplication();
  configurarApp(app);
  await app.init();
  prisma = app.get(PrismaService);

  await prisma.permiso.createMany({
    data: PERMISOS.map((codigo) => ({ codigo })),
    skipDuplicates: true,
  });
  empresaId = (
    await prisma.empresa.create({
      data: { nombre: `Empresa ${corrida}`, configuracion: { create: {} } },
    })
  ).id;
  const rol = async (
    base: string,
    todasLasSucursales: boolean,
    permisos: readonly CodigoPermiso[],
  ) =>
    (
      await prisma.rol.create({
        data: {
          nombre: `${base} ${corrida}`,
          todasLasSucursales,
          permisos: { create: permisos.map((p) => ({ permisoCodigo: p })) },
        },
      })
    ).id;
  rolAdmin = await rol('Administrador', true, PERMISOS);
  rolVendedor = await rol('Vendedor', false, PERMISOS_VENDEDOR);

  sucursales = [];
  for (const base of ['Uno', 'Dos']) {
    sucursales.push(
      (
        await prisma.sucursal.create({
          data: { empresaId, nombre: `${base} ${corrida}` },
        })
      ).id,
    );
  }
  const claveHash = await cifrarClave(CLAVE);
  await prisma.usuario.createMany({
    data: [
      { usuario: nombre('admin'), rolId: rolAdmin, sucursalId: null },
      {
        usuario: nombre('vendedor'),
        rolId: rolVendedor,
        sucursalId: sucursales[0],
      },
    ].map((u) => ({ ...u, empresaId, nombre: u.usuario, claveHash })),
  });
  admin = await entrar(nombre('admin'));
  vendedor = await entrar(nombre('vendedor'));
});

afterAll(() => app?.close());

describe('usuarios', () => {
  it('solo el administrador los administra', async () => {
    await vendedor.get('/usuarios').expect(403);
    await vendedor.get('/roles').expect(403);
    await vendedor.post('/usuarios').send({}).expect(403);
    const roles = (await admin.get('/roles').expect(200)).body as {
      id: number;
      nombre: string;
    }[];
    expect(roles).toEqual(
      expect.arrayContaining([
        { id: rolAdmin, nombre: `Administrador ${corrida}` },
      ]),
    );
  });

  it('crea, busca, edita y cierra sesiones al cambiar la clave', async () => {
    const usuario = nombre('Nuevo.Vendedor').toUpperCase();
    const creado = (
      await admin
        .post('/usuarios')
        .send({
          usuario: ` ${usuario} `,
          nombre: 'Persona Inventada',
          clave: 'otra-clave-1',
          rolId: rolVendedor,
          sucursalId: sucursales[1],
        })
        .expect(201)
    ).body as UsuarioDetalle;
    expect(creado).toMatchObject({
      usuario: usuario.toLowerCase(),
      rol: `Vendedor ${corrida}`,
      sucursalId: sucursales[1],
      sucursal: `Dos ${corrida}`,
      activo: true,
    });
    expect(creado).not.toHaveProperty('claveHash');

    const lista = (
      await admin
        .get('/usuarios')
        .query({ buscar: 'nuevo.vendedor', activo: 'true' })
        .expect(200)
    ).body as { datos: UsuarioDetalle[]; total: number };
    expect(lista.datos.map((u) => u.id)).toContain(creado.id);

    const nuevo = await entrar(usuario, 'otra-clave-1');
    await nuevo.get('/auth/yo').expect(200);

    await admin
      .patch(`/usuarios/${creado.id}`)
      .send({ clave: 'clave-cambiada' })
      .expect(200);
    await nuevo.get('/auth/yo').expect(401);
    await entrar(usuario, 'otra-clave-1', 401);
    const otraVez = await entrar(usuario, 'clave-cambiada');

    await admin
      .patch(`/usuarios/${creado.id}`)
      .send({ activo: false })
      .expect(200);
    await otraVez.get('/auth/yo').expect(401);
    await entrar(usuario, 'clave-cambiada', 401);
  });

  it('valida el nombre, la clave, el rol y la sucursal', async () => {
    const base = {
      usuario: nombre('valida'),
      nombre: 'Persona Inventada',
      clave: 'clave-larga',
      rolId: rolVendedor,
      sucursalId: sucursales[0],
    };
    await admin
      .post('/usuarios')
      .send({ ...base, usuario: 'con espacio' })
      .expect(400);
    await admin
      .post('/usuarios')
      .send({ ...base, clave: 'corta' })
      .expect(400);
    await admin
      .post('/usuarios')
      .send({ ...base, sucursalId: undefined })
      .expect(422);
    await admin
      .post('/usuarios')
      .send({ ...base, rolId: 999_999_999 })
      .expect(404);

    const r = await admin.post('/usuarios').send(base).expect(201);
    await admin.post('/usuarios').send(base).expect(409);

    // Al pasar a administrador pierde la sucursal.
    const id = (r.body as UsuarioDetalle).id;
    const editado = await admin
      .patch(`/usuarios/${id}`)
      .send({ rolId: rolAdmin })
      .expect(200);
    expect(editado.body).toMatchObject({ sucursalId: null, sucursal: null });
    await admin
      .patch(`/usuarios/${id}`)
      .send({ rolId: rolVendedor })
      .expect(422);
  });

  it('nadie se desactiva ni cambia su propio rol', async () => {
    const yo = (await admin.get('/auth/yo').expect(200)).body as {
      id: number;
    };
    await admin.patch(`/usuarios/${yo.id}`).send({ activo: false }).expect(422);
    await admin
      .patch(`/usuarios/${yo.id}`)
      .send({ rolId: rolVendedor, sucursalId: sucursales[0] })
      .expect(422);
    await admin
      .patch(`/usuarios/${yo.id}`)
      .send({ nombre: 'Admin Renombrado' })
      .expect(200);
  });

  it('no ve usuarios de otra empresa', async () => {
    const ajeno = await prisma.usuario.findFirstOrThrow({
      where: { empresaId: { not: empresaId } },
    });
    await admin.get(`/usuarios/${ajeno.id}`).expect(404);
    await admin
      .patch(`/usuarios/${ajeno.id}`)
      .send({ nombre: 'Otro nombre' })
      .expect(404);
  });
});

describe('inventario', () => {
  async function moto(sucursalId: number, marca: string, modelo: string) {
    const r = await admin
      .post('/motos')
      .send({
        chasis: `CH-${randomUUID().slice(0, 12)}`,
        motor: `MO-${randomUUID().slice(0, 12)}`,
        marca,
        modelo,
        anio: 2027,
        precio: '1000.00',
        sucursalId,
      })
      .expect(201);
    return (r.body as { id: number }).id;
  }

  it('filtra por sucursal, marca y modelo exactos', async () => {
    const marca = `Marca ${corrida}`;
    const a = await moto(sucursales[0], marca, 'Urbana');
    const b = await moto(sucursales[1], marca, 'Urbana');
    await moto(sucursales[0], marca, 'Urbana Plus');

    const ids = async (agente: Agente, query: object) =>
      (
        (await agente.get('/motos').query(query).expect(200)).body as {
          datos: { id: number }[];
        }
      ).datos.map((m) => m.id);

    expect(
      await ids(admin, { marca: marca.toUpperCase(), modelo: 'urbana' }),
    ).toEqual(expect.arrayContaining([a, b]));
    expect(
      await ids(admin, { marca, modelo: 'Urbana', sucursalId: sucursales[1] }),
    ).toEqual([b]);
    expect(await ids(vendedor, { marca, modelo: 'Urbana' })).toEqual([a]);
    await vendedor
      .get('/motos')
      .query({ sucursalId: sucursales[1] })
      .expect(403);
  });

  it('elimina solo motos disponibles que nunca se cotizaron', async () => {
    const libre = await moto(sucursales[0], `Marca ${corrida}`, 'Borrar');
    await vendedor.delete(`/motos/${libre}`).expect(403);
    await admin.delete(`/motos/${libre}`).expect(204);
    await admin.get(`/motos/${libre}`).expect(404);

    const cotizada = await moto(sucursales[0], `Marca ${corrida}`, 'Borrar');
    await prisma.plan.create({
      data: {
        empresaId,
        nombre: `Plan ${corrida}`,
        plazoMinimo: 4,
        plazoMaximo: 24,
        tasa: '3',
        primaMinimaPorcentaje: '10',
        moraPorcentaje: '5',
        gastosAdministrativos: '35',
      },
    });
    await vendedor
      .post('/cotizaciones')
      .send({
        motoId: cotizada,
        prima: '200.00',
        plazoMeses: 6,
        cliente: { nombre: 'Persona Inventada' },
      })
      .expect(201);
    const r = await admin.delete(`/motos/${cotizada}`).expect(409);
    expect((r.body as { message: string }).message).toMatch(/nunca se cotizó/);
  });
});

describe('sucursales', () => {
  // Una imagen PNG de 1×1.
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  const datos = {
    direccion: 'Dirección inventada',
    telefono: '2222-0000',
    whatsapp: '7000-0000',
    horario: 'Lunes a sábado, 8:00 a 17:00',
    mapaUrl: 'https://maps.example.com/lugar',
    departamento: 'Departamento Inventado',
    correo: 'sucursal@example.com',
    lat: 13.7,
    lon: -89.2,
  };

  it('el administrador las crea, edita, oculta y borra si no tienen datos', async () => {
    const r = await admin
      .post('/sucursales')
      .send({ nombre: `Nueva ${corrida}`, ...datos })
      .expect(201);
    const creada = r.body as { id: number };
    expect(r.body).toMatchObject({
      ...datos,
      fotoUrl: null,
      visibleEnWeb: true,
      activa: true,
    });
    await admin
      .post('/sucursales')
      .send({ nombre: `Nueva ${corrida}` })
      .expect(409);
    await admin
      .post('/sucursales')
      .send({ nombre: `Otra ${corrida}`, mapaUrl: 'javascript:alert(1)' })
      .expect(400);
    await admin
      .post('/sucursales')
      .send({ nombre: `Otra ${corrida}`, lat: 91 })
      .expect(400);

    const publicas = async () =>
      (
        (
          await request(app.getHttpServer())
            .get('/sucursales/publicas')
            .query({ empresaId })
            .expect(200)
        ).body as Record<string, unknown>[]
      ).map((s) => s.id);
    expect(await publicas()).toContain(creada.id);
    const publica = (
      (
        await request(app.getHttpServer())
          .get('/sucursales/publicas')
          .query({ empresaId })
      ).body as Record<string, unknown>[]
    ).find((s) => s.id === creada.id);
    expect(publica).not.toHaveProperty('visibleEnWeb');
    expect(publica).not.toHaveProperty('activa');

    await admin
      .patch(`/sucursales/${creada.id}`)
      .send({ visibleEnWeb: false })
      .expect(200);
    expect(await publicas()).not.toContain(creada.id);
    const todas = (await admin.get('/sucursales').expect(200)).body as {
      id: number;
    }[];
    expect(todas.map((s) => s.id)).toContain(creada.id);

    await admin.delete(`/sucursales/${creada.id}`).expect(204);
    await admin.patch(`/sucursales/${creada.id}`).send({}).expect(404);
  });

  it('no borra una sucursal con datos y el vendedor no la toca', async () => {
    const r = await admin.delete(`/sucursales/${sucursales[0]}`).expect(409);
    expect((r.body as { message: string }).message).toMatch(/Ocúltala/);
    await vendedor.post('/sucursales').send({ nombre: 'Algo' }).expect(403);
    await vendedor
      .patch(`/sucursales/${sucursales[0]}`)
      .send({ nombre: 'Algo más' })
      .expect(403);
    await vendedor.delete(`/sucursales/${sucursales[0]}`).expect(403);
    const propias = (await vendedor.get('/sucursales').expect(200)).body as {
      id: number;
    }[];
    expect(propias.map((s) => s.id)).toEqual([sucursales[0]]);
  });

  it('sube la foto, la sirve y reemplaza la anterior', async () => {
    const id = sucursales[1];
    await admin
      .post(`/sucursales/${id}/foto`)
      .attach('foto', Buffer.from('no es una imagen'), 'foto.png')
      .expect(422);
    await admin.post(`/sucursales/${id}/foto`).expect(422);
    await admin
      .post(`/sucursales/${id}/foto`)
      .attach('foto', Buffer.alloc(5 * 1024 * 1024 + 1), 'grande.jpg')
      .expect(413);
    await vendedor
      .post(`/sucursales/${id}/foto`)
      .attach('foto', PNG, 'foto.png')
      .expect(403);

    const subir = async () =>
      (
        (
          await admin
            .post(`/sucursales/${id}/foto`)
            .attach('foto', PNG, 'foto.png')
            .expect(200)
        ).body as { fotoUrl: string }
      ).fotoUrl;
    const primera = await subir();
    expect(primera).toMatch(/^\/archivos\/sucursales\/\d+-[\w-]+\.png$/);
    const servida = await request(app.getHttpServer()).get(primera).expect(200);
    expect(servida.headers['content-type']).toBe('image/png');

    const segunda = await subir();
    expect(segunda).not.toBe(primera);
    expect(
      existsSync(
        join(
          process.env.ARCHIVOS_DIR!,
          'sucursales',
          primera.split('/').pop()!,
        ),
      ),
    ).toBe(false);
    await request(app.getHttpServer()).get(primera).expect(404);
    // Una ruta que intenta salir de la carpeta se rechaza.
    await request(app.getHttpServer())
      .get('/archivos/../package.json')
      .expect(403);
  });
});

describe('cierre de caja', () => {
  it('cierra un mes terminado con sus totales y lo protege', async () => {
    await prisma.plan.upsert({
      where: { empresaId_nombre: { empresaId, nombre: `Plan ${corrida}` } },
      update: {},
      create: {
        empresaId,
        nombre: `Plan ${corrida}`,
        plazoMinimo: 4,
        plazoMaximo: 24,
        tasa: '3',
        primaMinimaPorcentaje: '10',
        moraPorcentaje: '5',
        gastosAdministrativos: '35',
      },
    });
    const sucursalId = sucursales[0];
    const moto = await admin
      .post('/motos')
      .send({
        chasis: `CH-${randomUUID().slice(0, 12)}`,
        motor: `MO-${randomUUID().slice(0, 12)}`,
        marca: 'Marca',
        modelo: 'Caja',
        anio: 2027,
        precio: '1000.00',
        sucursalId,
      })
      .expect(201);
    const cotizacion = await vendedor
      .post('/cotizaciones')
      .send({
        motoId: (moto.body as { id: number }).id,
        prima: '200.00',
        plazoMeses: 6,
        cliente: {
          nombre: 'Persona Inventada',
          dui: `${String(Date.now()).slice(-8)}-0`,
        },
      })
      .expect(201);
    const contrato = (
      await vendedor
        .post(`/cotizaciones/${(cotizacion.body as { id: number }).id}/firmar`)
        .send({})
        .expect(201)
    ).body as { id: number; cuotas: { monto: string }[] };
    const pago = (
      await vendedor
        .post(`/contratos/${contrato.id}/pagos`)
        .send({
          claveIdempotencia: randomUUID(),
          monto: contrato.cuotas[0].monto,
          recibido: contrato.cuotas[0].monto,
        })
        .expect(201)
    ).body as { id: number; monto: string };

    // Se pasan al mes anterior, que ya terminó.
    const ahora = new Date();
    const anterior = new Date(
      Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - 1, 15, 18),
    );
    const anio = anterior.getUTCFullYear();
    const mes = anterior.getUTCMonth() + 1;
    await prisma.contrato.update({
      where: { id: contrato.id },
      data: { fechaFirma: new Date(Date.UTC(anio, mes - 1, 15)) },
    });
    await prisma.pago.update({
      where: { id: pago.id },
      data: { creadoEn: anterior },
    });

    await vendedor
      .post('/caja/cierres')
      .send({ anio, mes, sucursalId })
      .expect(403);
    await admin
      .post('/caja/cierres')
      .send({
        anio: ahora.getUTCFullYear() + 1,
        mes: 1,
        sucursalId,
      })
      .expect(422);

    const cierre = await admin
      .post('/caja/cierres')
      .send({ anio, mes, sucursalId, nota: 'Cuadró' })
      .expect(201);
    expect(cierre.body).toMatchObject({
      anio,
      mes,
      sucursalId,
      sucursal: `Uno ${corrida}`,
      primas: '200.00',
      gastos: '35.00',
      cantidadVentas: 1,
      total: pago.monto,
      cantidadCobros: 1,
      nota: 'Cuadró',
    });
    await admin
      .post('/caja/cierres')
      .send({ anio, mes, sucursalId })
      .expect(409);

    const lista = (
      await vendedor.get('/caja/cierres').query({ anio }).expect(200)
    ).body as { id: number }[];
    expect(lista.map((c) => c.id)).toEqual([
      (cierre.body as { id: number }).id,
    ]);
    await vendedor
      .get('/caja/cierres')
      .query({ sucursalId: sucursales[1] })
      .expect(403);

    const r = await admin
      .post(`/pagos/${pago.id}/anular`)
      .send({ motivo: 'Motivo de prueba' })
      .expect(409);
    expect((r.body as { message: string }).message).toMatch(/ya está cerrada/);
  });
});

describe('facturas', () => {
  it('arma borradores de una venta o un cobro, sin emitir', async () => {
    const contrato = await prisma.contrato.findFirstOrThrow({
      where: { empresaId, estado: { not: 'ANULADO' } },
      include: { pagos: true },
    });
    const pago = contrato.pagos[0];

    await vendedor.get('/facturas').expect(403);
    await admin
      .post('/facturas')
      .send({ tipo: '01', contratoId: contrato.id, pagoId: pago.id })
      .expect(400);
    await admin
      .post('/facturas')
      .send({ tipo: '02', contratoId: 1 })
      .expect(400);
    await admin
      .post('/facturas')
      .send({ tipo: '03', contratoId: contrato.id })
      .expect(422);

    const venta = await admin
      .post('/facturas')
      .send({
        tipo: '01',
        contratoId: contrato.id,
        receptor: { correo: 'persona@example.com' },
      })
      .expect(201);
    expect(venta.body).toMatchObject({
      tipo: '01',
      estado: 'BORRADOR',
      numeroControl: null,
      contratoId: contrato.id,
      pagoId: null,
      cliente: 'Persona Inventada',
      receptor: { correo: 'persona@example.com' },
    });
    expect(
      (venta.body as { codigoGeneracion: string }).codigoGeneracion,
    ).toMatch(/^[0-9a-f-]{36}$/);
    await admin
      .post('/facturas')
      .send({ tipo: '01', contratoId: contrato.id })
      .expect(409);

    const cobro = await admin
      .post('/facturas')
      .send({ tipo: '01', pagoId: pago.id })
      .expect(201);
    expect((cobro.body as { total: string }).total).toBe(aTexto(pago.monto));

    const lista = (
      await admin
        .get('/facturas')
        .query({ buscar: 'persona inventada' })
        .expect(200)
    ).body as { datos: { id: number }[]; total: number };
    expect(lista.datos.map((f) => f.id)).toEqual(
      expect.arrayContaining([
        (venta.body as { id: number }).id,
        (cobro.body as { id: number }).id,
      ]),
    );
    await admin
      .get(`/facturas/${(venta.body as { id: number }).id}`)
      .expect(200);
    await admin
      .post(`/facturas/${(venta.body as { id: number }).id}/emitir`)
      .expect(501);
  });
});

describe('artículos del almacén', () => {
  it('se crean, filtran, ajustan de stock y borran', async () => {
    const categoria = `Cocina ${corrida}`;
    const base = {
      categoria,
      nombre: 'Licuadora de prueba',
      marca: 'Marca Inventada',
      stock: 1,
      sucursalId: sucursales[0],
    };
    await vendedor.post('/articulos').send(base).expect(403);
    const r = await admin.post('/articulos').send(base).expect(201);
    const articulo = r.body as { id: number };
    expect(r.body).toMatchObject({ ...base, precio: null, activo: true });
    await admin
      .post('/articulos')
      .send({ ...base, nombre: 'LICUADORA DE PRUEBA' })
      .expect(409);
    await admin
      .post('/articulos')
      .send({ ...base, precio: 12.5 })
      .expect(400);
    const otra = await admin
      .post('/articulos')
      .send({
        ...base,
        marca: '',
        precio: '45.00',
        stock: 0,
        sucursalId: sucursales[1],
      })
      .expect(201);
    expect(otra.body).toMatchObject({ marca: null, precio: '45.00' });

    const ids = async (agente: Agente, query: object) =>
      (
        (await agente.get('/articulos').query(query).expect(200)).body as {
          datos: { id: number }[];
        }
      ).datos.map((a) => a.id);
    expect(await ids(admin, { categoria, conStock: 'true' })).toEqual([
      articulo.id,
    ]);
    expect(await ids(admin, { categoria, conStock: 'false' })).toEqual([
      (otra.body as { id: number }).id,
    ]);
    expect(await ids(vendedor, { categoria })).toEqual([articulo.id]);
    await vendedor
      .get('/articulos')
      .query({ sucursalId: sucursales[1] })
      .expect(403);
    const categorias = (await vendedor.get('/articulos/categorias').expect(200))
      .body as string[];
    expect(categorias).toContain(categoria);

    const stock = async (cambio: number, esperado: number) =>
      admin
        .post(`/articulos/${articulo.id}/stock`)
        .send({ cambio })
        .expect(esperado);
    expect((await stock(2, 200)).body).toMatchObject({ stock: 3 });
    expect((await stock(-3, 200)).body).toMatchObject({ stock: 0 });
    await stock(-1, 422);
    await stock(0, 400);

    const editado = await admin
      .patch(`/articulos/${articulo.id}`)
      .send({ precio: '30.00', activo: false, marca: null })
      .expect(200);
    expect(editado.body).toMatchObject({
      precio: '30.00',
      activo: false,
      marca: null,
    });
    await admin
      .patch(`/articulos/${articulo.id}`)
      .send({ nombre: null })
      .expect(400);
    await admin
      .patch(`/articulos/${articulo.id}`)
      .send({ activo: null })
      .expect(422);

    await vendedor.delete(`/articulos/${articulo.id}`).expect(403);
    await admin.delete(`/articulos/${articulo.id}`).expect(204);
    await admin.get(`/articulos/${articulo.id}`).expect(404);
  });
});

describe('estado de pago de los clientes', () => {
  const fecha = hoy();
  let numeroDui = Number(String(Date.now()).slice(-7)) * 10;

  /** Firma un contrato de 6 cuotas y mueve sus vencimientos. */
  async function contratoQueVence(nombre: string, primera: Date) {
    await prisma.plan.upsert({
      where: { empresaId_nombre: { empresaId, nombre: `Plan ${corrida}` } },
      update: {},
      create: {
        empresaId,
        nombre: `Plan ${corrida}`,
        plazoMinimo: 4,
        plazoMaximo: 24,
        tasa: '3',
        primaMinimaPorcentaje: '10',
        moraPorcentaje: '5',
        gastosAdministrativos: '35',
      },
    });
    const moto = await admin
      .post('/motos')
      .send({
        chasis: `CH-${randomUUID().slice(0, 12)}`,
        motor: `MO-${randomUUID().slice(0, 12)}`,
        marca: 'Marca',
        modelo: 'Estado',
        anio: 2027,
        precio: '1000.00',
        sucursalId: sucursales[0],
      })
      .expect(201);
    numeroDui += 1;
    const cotizacion = await vendedor
      .post('/cotizaciones')
      .send({
        motoId: (moto.body as { id: number }).id,
        prima: '200.00',
        plazoMeses: 6,
        cliente: {
          nombre: `${nombre} ${corrida}`,
          dui: `${String(numeroDui).padStart(8, '0').slice(-8)}-0`,
        },
      })
      .expect(201);
    const contrato = (
      await vendedor
        .post(`/cotizaciones/${(cotizacion.body as { id: number }).id}/firmar`)
        .send({})
        .expect(201)
    ).body as { id: number; cliente: { id: number } };
    const cuotas = await prisma.cuota.findMany({
      where: { contratoId: contrato.id },
    });
    for (const cuota of cuotas) {
      await prisma.cuota.update({
        where: { id: cuota.id },
        data: { fechaVencimiento: sumarMeses(primera, cuota.numero - 1) },
      });
    }
    return { contratoId: contrato.id, clienteId: contrato.cliente.id };
  }

  type Cliente = {
    id: number;
    resumen: {
      estadoPago: string;
      contratosActivos: number;
      saldo: string;
      exigibleHoy: string;
      diasAtraso: number;
      proximaCuota: { fechaVencimiento: string; totalPendiente: string } | null;
    };
  };
  const clientes = async (query: object) =>
    (
      (await vendedor.get('/clientes').query(query).expect(200)).body as {
        datos: Cliente[];
      }
    ).datos;
  const resumenDe = async (id: number) =>
    (await clientes({ buscar: corrida, porPagina: 100 })).find(
      (c) => c.id === id,
    )!.resumen;

  it('separa clientes en mora, por vencer, al día y sin contrato', async () => {
    const atrasado = await contratoQueVence('Atrasado', sumarDias(fecha, -10));
    const pronto = await contratoQueVence('Pronto', sumarDias(fecha, 3));

    const mora = await resumenDe(atrasado.clienteId);
    expect(mora).toMatchObject({
      estadoPago: 'EN_MORA',
      contratosActivos: 1,
      diasAtraso: 10,
    });
    expect(Number(mora.exigibleHoy)).toBeGreaterThan(0);
    expect(mora.proximaCuota?.fechaVencimiento).toBe(
      fechaATexto(sumarMeses(sumarDias(fecha, -10), 1)),
    );

    const porVencer = await resumenDe(pronto.clienteId);
    expect(porVencer).toMatchObject({
      estadoPago: 'POR_VENCER',
      diasAtraso: 0,
      exigibleHoy: '0.00',
      proximaCuota: { fechaVencimiento: fechaATexto(sumarDias(fecha, 3)) },
    });

    const ids = async (estadoPago: string, dias?: number) =>
      (
        await clientes({ buscar: corrida, estadoPago, dias, porPagina: 100 })
      ).map((c) => c.id);
    expect(await ids('EN_MORA')).toContain(atrasado.clienteId);
    expect(await ids('EN_MORA')).not.toContain(pronto.clienteId);
    expect(await ids('POR_VENCER')).toContain(pronto.clienteId);
    expect(await ids('POR_VENCER')).not.toContain(atrasado.clienteId);
    expect(await ids('POR_VENCER', 2)).not.toContain(pronto.clienteId);
    expect(await ids('AL_DIA', 2)).toContain(pronto.clienteId);
    await vendedor.get('/clientes').query({ estadoPago: 'OTRO' }).expect(400);

    // La lista de contratos del cliente trae lo mismo.
    const lista = (
      await vendedor
        .get('/contratos')
        .query({ clienteId: atrasado.clienteId })
        .expect(200)
    ).body as { datos: Record<string, unknown>[]; total: number };
    expect(lista.total).toBe(1);
    expect(lista.datos[0]).toMatchObject({
      id: atrasado.contratoId,
      sucursalId: sucursales[0],
      moto: 'Marca Estado 2027',
      plazoMeses: 6,
      diasAtraso: 10,
      exigibleHoy: mora.exigibleHoy,
      proximaCuota: { numero: 2 },
    });

    // El reporte de por vencer la incluye con los días que faltan.
    const reporte = (
      await vendedor.get('/reportes/cuotas-por-vencer').expect(200)
    ).body as {
      detalle: { contratoId: number; cuota: number; diasParaVencer: number }[];
    };
    expect(reporte.detalle).toContainEqual(
      expect.objectContaining({
        contratoId: pronto.contratoId,
        cuota: 1,
        diasParaVencer: 3,
      }),
    );
    expect(
      reporte.detalle.some(
        (d) => d.contratoId === atrasado.contratoId && d.cuota === 1,
      ),
    ).toBe(false);

    // Al pagar todo lo exigible queda al día y la cuota trae su fecha de pago.
    const exigible = mora.exigibleHoy;
    await vendedor
      .post(`/contratos/${atrasado.contratoId}/pagos`)
      .send({
        claveIdempotencia: randomUUID(),
        monto: exigible,
        recibido: exigible,
      })
      .expect(201);
    expect(await resumenDe(atrasado.clienteId)).toMatchObject({
      estadoPago: 'AL_DIA',
      diasAtraso: 0,
      exigibleHoy: '0.00',
    });
    const detalle = (
      await vendedor.get(`/contratos/${atrasado.contratoId}`).expect(200)
    ).body as { cuotas: { pagada: boolean; fechaPago: string | null }[] };
    expect(detalle.cuotas[0]).toMatchObject({
      pagada: true,
      fechaPago: fechaATexto(fecha),
    });
    expect(detalle.cuotas[1].fechaPago).toBeNull();
  });

  it('un cliente sin contrato vigente sale como SIN_CONTRATO', async () => {
    const r = await vendedor
      .post('/clientes')
      .send({ nombre: `Sin contrato ${corrida}` })
      .expect(201);
    const id = (r.body as { id: number }).id;
    expect(await resumenDe(id)).toEqual({
      estadoPago: 'SIN_CONTRATO',
      contratosActivos: 0,
      saldo: '0.00',
      exigibleHoy: '0.00',
      diasAtraso: 0,
      proximaCuota: null,
    });
    const sin = await clientes({
      buscar: corrida,
      estadoPago: 'SIN_CONTRATO',
      porPagina: 100,
    });
    expect(sin.map((c) => c.id)).toContain(id);
  });
});

describe('marcas de motos', () => {
  const crearMoto = (marca: string, modelo: string) =>
    admin.post('/motos').send({
      chasis: `CH-${randomUUID().slice(0, 12)}`,
      motor: `MO-${randomUUID().slice(0, 12)}`,
      marca,
      modelo,
      anio: 2026,
      precio: '1999.00',
      sucursalId: sucursales[0],
    });
  type Marca = {
    id: number;
    nombre: string;
    logoUrl: string | null;
    modelos: number;
    modelosWeb: number;
    motos: number;
  };
  const marcas = async () =>
    (await vendedor.get('/marcas').expect(200)).body as Marca[];

  it('se crean, no se repiten y solo las cambia el administrador', async () => {
    const nombre = `Única ${corrida}`;
    const r = await admin
      .post('/marcas')
      .send({ nombre: ` ${nombre} ` })
      .expect(201);
    const { id } = r.body as Marca;
    expect(r.body).toEqual({
      id,
      nombre,
      logoUrl: null,
      modelos: 0,
      modelosWeb: 0,
      motos: 0,
    });
    await admin
      .post('/marcas')
      .send({ nombre: nombre.toUpperCase() })
      .expect(409);
    await admin.post('/marcas').send({ nombre: '  ' }).expect(400);
    await vendedor.post('/marcas').send({ nombre: 'Otra' }).expect(403);
    await vendedor.patch(`/marcas/${id}`).send({ nombre: 'X' }).expect(403);
    await vendedor.delete(`/marcas/${id}`).expect(403);
    await vendedor.post(`/marcas/${id}/logo`).expect(403);
    await admin.delete(`/marcas/${id}`).expect(204);
    await admin.delete(`/marcas/${id}`).expect(404);
  });

  it('la moto usa la registrada o la registra, y el cambio de nombre llega a sus modelos', async () => {
    // El guion bajo no debe funcionar como comodín.
    const nombre = `Mar_ca ${corrida}`;
    const parecida = `MarXca ${corrida}`;
    const [a, b, c] = await Promise.all([
      crearMoto(nombre, 'Uno'),
      crearMoto(nombre, 'Dos'),
      crearMoto(parecida, 'Uno'),
    ]);
    expect([a.status, b.status, c.status]).toEqual([201, 201, 201]);
    const otra = await crearMoto(nombre.toUpperCase(), 'Tres').expect(201);
    expect((otra.body as { marca: string }).marca).toBe(nombre);

    const { id } = (await marcas()).find((m) => m.nombre === nombre)!;
    await admin.delete(`/marcas/${id}`).expect(409);
    await admin
      .patch(`/marcas/${id}`)
      .send({ nombre: parecida.toLowerCase() })
      .expect(409);
    const nuevo = `Nueva ${corrida}`;
    const r = await admin
      .patch(`/marcas/${id}`)
      .send({ nombre: nuevo })
      .expect(200);
    expect(r.body).toEqual({
      id,
      nombre: nuevo,
      logoUrl: null,
      modelos: 3,
      modelosWeb: 0,
      motos: 3,
    });
    const moto = (a.body as { id: number }).id;
    expect((await admin.get(`/motos/${moto}`)).body).toMatchObject({
      marca: nuevo,
    });
    expect((await marcas()).find((m) => m.nombre === parecida)?.modelos).toBe(
      1,
    );
  });

  it('se borra con sus modelos vacíos, pero no con motos ni fichas web', async () => {
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const nombre = `Vacía ${corrida}`;
    const moto = (await crearMoto(nombre, 'Uno').expect(201)).body as {
      id: number;
      modeloId: number;
    };
    const modelo = `/modelos/${moto.modeloId}`;
    const { fotos } = (
      await admin
        .post(`${modelo}/fotos`)
        .attach('foto', PNG, 'a.png')
        .expect(201)
    ).body as { fotos: string[] };
    const marca = async () => (await marcas()).find((m) => m.nombre === nombre);
    const { id } = (await marca())!;

    await admin.delete(`/marcas/${id}`).expect(409);
    await admin.delete(`/motos/${moto.id}`).expect(204);
    await admin
      .patch(modelo)
      .send({ clave: `v-${corrida}` })
      .expect(200);
    expect(await marca()).toMatchObject({
      modelos: 1,
      modelosWeb: 1,
      motos: 0,
    });
    await admin.delete(`/marcas/${id}`).expect(409);
    await admin.get(fotos[0]).expect(200);

    await admin.patch(modelo).send({ clave: null }).expect(200);
    await admin.delete(`/marcas/${id}`).expect(204);
    expect(await marca()).toBeUndefined();
    await admin.get(modelo).expect(404);
    await admin.get(fotos[0]).expect(404);
  });

  it('guarda el logo, reemplaza el anterior y lo muestra en la web', async () => {
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const { id } = (
      await admin
        .post('/marcas')
        .send({ nombre: `Logo ${corrida}` })
        .expect(201)
    ).body as Marca;
    const ruta = `/marcas/${id}/logo`;
    await admin.post(ruta).expect(422);
    await admin
      .post(ruta)
      .attach('logo', Buffer.from('no'), 'a.png')
      .expect(422);
    const subir = async () =>
      (
        (await admin.post(ruta).attach('logo', PNG, 'a.png').expect(201))
          .body as Marca
      ).logoUrl!;
    const primero = await subir();
    const segundo = await subir();
    await admin.get(primero).expect(404);
    await admin.get(segundo).expect(200);
    const web = await request(app.getHttpServer())
      .get('/catalogo/marcas')
      .query({ empresaId })
      .expect(200);
    expect(web.body).toContainEqual({
      id,
      nombre: `Logo ${corrida}`,
      logoUrl: segundo,
    });
    await admin.delete(`/marcas/${id}`).expect(204);
    await admin.get(segundo).expect(404);
  });
});

describe('modelos y catálogo de la web', () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );

  it('el administrador edita la ficha y las fotos; la web la muestra', async () => {
    const marca = `Web ${corrida}`;
    const moto = await admin
      .post('/motos')
      .send({
        chasis: `CH-${randomUUID().slice(0, 12)}`,
        motor: `MO-${randomUUID().slice(0, 12)}`,
        marca,
        modelo: 'Catálogo 200',
        anio: 2026,
        precio: '1999.00',
        sucursalId: sucursales[0],
      })
      .expect(201);
    const modeloId = (moto.body as { modeloId: number }).modeloId;
    expect(modeloId).toEqual(expect.any(Number));

    const lista = (await vendedor.get('/modelos').expect(200)).body as {
      id: number;
      disponibles: number;
    }[];
    expect(lista.find((m) => m.id === modeloId)?.disponibles).toBe(1);

    const clave = `cat-${corrida}`;
    await vendedor
      .patch(`/modelos/${modeloId}`)
      .send({ categoria: 'Naked' })
      .expect(403);
    await admin
      .patch(`/modelos/${modeloId}`)
      .send({ clave: 'Con Mayúsculas' })
      .expect(400);
    const editado = await admin
      .patch(`/modelos/${modeloId}`)
      .send({
        clave,
        categoria: 'Naked',
        cc: 200,
        precioWeb: '1899.00',
        precioAntes: '1999.00',
        specs: { Potencia: '15 hp', Frenos: 'Disco' },
      })
      .expect(200);
    expect(editado.body).toMatchObject({
      clave,
      cc: 200,
      precioWeb: '1899.00',
      specs: { Potencia: '15 hp', Frenos: 'Disco' },
      fotos: [],
      visibleEnWeb: true,
    });
    await admin
      .patch(`/modelos/${modeloId}`)
      .send({ fotos: ['/img/inventada.webp'] })
      .expect(422);

    const subir = async () =>
      (
        (
          await admin
            .post(`/modelos/${modeloId}/fotos`)
            .attach('foto', PNG, 'foto.png')
            .expect(201)
        ).body as { fotos: string[] }
      ).fotos;
    await admin
      .post(`/modelos/${modeloId}/fotos`)
      .attach('foto', Buffer.from('nada'), 'x.png')
      .expect(422);
    await subir();
    const fotos = await subir();
    expect(fotos).toHaveLength(2);
    const [primera, segunda] = fotos;
    await request(app.getHttpServer()).get(primera).expect(200);

    const reordenado = await admin
      .patch(`/modelos/${modeloId}`)
      .send({ fotos: [segunda, primera] })
      .expect(200);
    expect((reordenado.body as { fotos: string[] }).fotos).toEqual([
      segunda,
      primera,
    ]);
    const quitada = await admin
      .delete(`/modelos/${modeloId}/fotos`)
      .query({ ruta: primera })
      .expect(200);
    expect((quitada.body as { fotos: string[] }).fotos).toEqual([segunda]);
    await request(app.getHttpServer()).get(primera).expect(404);
    await admin
      .delete(`/modelos/${modeloId}/fotos`)
      .query({ ruta: primera })
      .expect(404);

    const catalogo = async () =>
      (
        await request(app.getHttpServer())
          .get('/catalogo/motos')
          .query({ empresaId })
          .expect(200)
      ).body as { id: number; existencias: unknown[] }[];
    const ficha = (await catalogo()).find((m) => m.id === modeloId);
    expect(ficha).toEqual({
      id: modeloId,
      clave,
      marca,
      nombre: 'Catálogo 200',
      categoria: 'Naked',
      cc: 200,
      precio: '1899.00',
      antes: '1999.00',
      specs: { Potencia: '15 hp', Frenos: 'Disco' },
      fotos: [segunda],
      existencias: [
        {
          sucursalId: sucursales[0],
          sucursal: `Uno ${corrida}`,
          disponibles: 1,
        },
      ],
    });

    await admin
      .patch(`/modelos/${modeloId}`)
      .send({ visibleEnWeb: false })
      .expect(200);
    expect((await catalogo()).some((m) => m.id === modeloId)).toBe(false);
  });

  it('agrupa los artículos de varias sucursales en la web', async () => {
    const nombre = `Refri ${corrida}`;
    for (const [i, sucursalId] of sucursales.entries()) {
      await admin
        .post('/articulos')
        .send({
          sucursalId,
          categoria: 'Refrigeración',
          nombre,
          marca: 'GRS',
          precio: i === 0 ? '599.00' : '549.00',
          stock: i + 1,
        })
        .expect(201);
    }
    const lista = (
      await request(app.getHttpServer())
        .get('/catalogo/articulos')
        .query({ empresaId })
        .expect(200)
    ).body as { nombre: string }[];
    expect(lista.find((a) => a.nombre === nombre)).toEqual({
      clave: `refri-${corrida}`.toLowerCase(),
      categoria: 'Refrigeración',
      nombre,
      marca: 'GRS',
      precio: '549.00',
      fotos: [],
      existencias: sucursales.map((sucursalId, i) => ({
        sucursalId,
        sucursal: `${['Uno', 'Dos'][i]} ${corrida}`,
        disponibles: i + 1,
      })),
    });
  });
});
