import { randomInt, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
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
import { hoy, sumarMeses } from '../src/common/fechas.js';
import { configurarApp } from '../src/configurar-app.js';
import { cifrarClave } from '../src/modules/auth/clave.js';
import { ColaDteService } from '../src/modules/dte/cola.service.js';
import type { ContratoRespuesta } from '../src/modules/contratos/contratos.dto.js';
import { ContratosService } from '../src/modules/contratos/contratos.service.js';
import type { DteDetalle, EventoDetalle } from '../src/modules/dte/dte.dto.js';
import { HaciendaCliente } from '../src/modules/dte/hacienda.js';
import type { PagoRespuesta } from '../src/modules/pagos/pagos.dto.js';
import type {
  SinDocumento,
  VentaRespuesta,
} from '../src/modules/ventas/ventas.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { crearSimulador } from './simulador-hacienda.js';

const CLAVE = 'clave-solo-de-prueba';
/** Se buscan después en la base y en los registros. */
const SECRETOS = {
  DTE_MH_CLAVE: `secreto-mh-${randomUUID()}`,
  DTE_FIRMADOR_CLAVE: `secreto-firma-${randomUUID()}`,
};
process.env.ARCHIVOS_DIR = mkdtempSync(join(tmpdir(), 'sgmotos-'));

const corrida = randomUUID().slice(0, 8);
type Agente = ReturnType<typeof request.agent>;
let app: INestApplication<App>;
let prisma: PrismaService;
let cola: ColaDteService;
let simulador: Awaited<ReturnType<typeof crearSimulador>>;
let admin: Agente, vendedor: Agente;
let empresaId: number, modeloId: number;
let sucursales: number[], cajas: number[];
const salida: string[] = [];
let serie = 0;

beforeAll(async () => {
  simulador = await crearSimulador();
  Object.assign(process.env, {
    DTE_AMBIENTE: '00',
    DTE_PERMITIR_PRODUCCION: '',
    DTE_SIMULADOR_URL: simulador.url,
    DTE_FIRMADOR_URL: simulador.url,
    DTE_MH_USUARIO: 'usuario-de-prueba',
    ...SECRETOS,
  });
  for (const flujo of [process.stdout, process.stderr]) {
    const escribir = flujo.write.bind(flujo) as (...a: unknown[]) => boolean;
    flujo.write = (...args: unknown[]) => {
      salida.push(String(args[0]));
      return escribir(...args);
    };
  }

  const modulo = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = modulo.createNestApplication();
  configurarApp(app);
  await app.init();
  prisma = app.get(PrismaService);
  cola = app.get(ColaDteService);
  app.get(HaciendaCliente).esperaMs = 300;
  // Restos de una corrida anterior que se cortó.
  await prisma.dte.updateMany({
    where: { proximoIntentoEn: { not: null } },
    data: { proximoIntentoEn: null },
  });
  await prisma.dteEvento.updateMany({
    where: { proximoIntentoEn: { not: null } },
    data: { proximoIntentoEn: null },
  });

  await prisma.permiso.createMany({
    data: PERMISOS.map((codigo) => ({ codigo })),
    skipDuplicates: true,
  });
  empresaId = (
    await prisma.empresa.create({ data: { nombre: `Ventas ${corrida}` } })
  ).id;
  sucursales = [];
  for (const base of ['Uno', 'Dos']) {
    const { id } = await prisma.sucursal.create({
      data: {
        empresaId,
        nombre: `${base} ${corrida}`,
        direccion: 'Calle inventada 1',
      },
    });
    sucursales.push(id);
  }
  const claveHash = await cifrarClave(CLAVE);
  const usuario = async (
    base: string,
    permisos: readonly CodigoPermiso[],
    sucursalId: number | null,
  ) => {
    const nombre = `${base}-${corrida}`;
    await prisma.usuario.create({
      data: {
        usuario: nombre,
        nombre,
        claveHash,
        empresa: { connect: { id: empresaId } },
        ...(sucursalId && { sucursal: { connect: { id: sucursalId } } }),
        rol: {
          create: {
            nombre,
            todasLasSucursales: sucursalId === null,
            permisos: { create: permisos.map((p) => ({ permisoCodigo: p })) },
          },
        },
      },
    });
    const agente = request.agent(app.getHttpServer());
    await agente
      .post('/auth/login')
      .send({ usuario: nombre, clave: CLAVE })
      .expect(200);
    return agente;
  };
  admin = await usuario('admin', PERMISOS, null);
  vendedor = await usuario('vendedor', PERMISOS_VENDEDOR, sucursales[0]);
  modeloId = (
    await prisma.modelo.create({
      data: { empresaId, marca: 'Marca A', nombre: `Urbana ${corrida}` },
    })
  ).id;
});

afterAll(async () => {
  simulador?.cerrar();
  await app?.close();
});

const nuevaMoto = async (
  precio = '1130.00',
  color: string | null = 'Rojo',
  sucursal = 0,
) =>
  prisma.moto.create({
    data: {
      empresaId,
      sucursalId: sucursales[sucursal],
      modeloId,
      precio,
      color,
      anio: 2026,
      chasis: `CH-${corrida}-${++serie}`,
      motor: `MO-${corrida}-${serie}`,
    },
  });

const cuerpo = (motoId: number, monto = '1130.00', caja = 0) => ({
  claveIdempotencia: randomUUID(),
  puntoVentaId: cajas[caja],
  lineas: [{ motoId }],
  pagos: [{ codigo: '01', monto }],
});

async function vender(datos?: object): Promise<VentaRespuesta> {
  const r = await admin
    .post('/ventas')
    .send(datos ?? cuerpo((await nuevaMoto()).id));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body as VentaRespuesta;
}

const ver = async (id: number | null) =>
  (await admin.get(`/dte/${id}`).expect(200)).body as DteDetalle;

const codigoDe = async (id: number | null) => (await ver(id)).codigoGeneracion;

/** Adelanta la espera entre intentos. */
async function procesar(id: number | null) {
  await prisma.dte.updateMany({
    where: { id: id!, proximoIntentoEn: { not: null } },
    data: { proximoIntentoEn: new Date(0) },
  });
  await cola.procesarPendientes();
  return ver(id);
}

const envios = () =>
  simulador.llamadas.filter((l) => l.endsWith('/recepciondte')).length;

describe('configuración fiscal', () => {
  it('sin configurar no se vende ni se aparta la moto', async () => {
    const caja = await admin
      .post('/configuracion-fiscal/puntos-venta')
      .send({ sucursalId: sucursales[0], codigoMh: 'P001', nombre: 'Caja 1' })
      .expect(201);
    cajas = [(caja.body as { id: number }).id];
    const moto = await nuevaMoto();
    const sinIva = await admin.post('/ventas').send(cuerpo(moto.id));
    expect(sinIva.status).toBe(422);
    expect(sinIva.text).toContain('si los precios incluyen IVA');

    await admin
      .patch('/configuracion-fiscal')
      .send({ preciosIncluyenIva: true })
      .expect(200);
    const incompleta = await admin.post('/ventas').send(cuerpo(moto.id));
    expect(incompleta.status).toBe(422);
    expect(incompleta.text).toContain('razón social');
    expect(incompleta.text).toContain('NIT de la empresa');
    expect(incompleta.text).toContain('código de Hacienda de la sucursal');
    expect(await prisma.moto.findUnique({ where: { id: moto.id } })).toEqual(
      expect.objectContaining({ estado: 'DISPONIBLE' }),
    );
    expect(await prisma.venta.count({ where: { empresaId } })).toBe(0);
  });

  it('se completa con códigos de los catálogos', async () => {
    await admin
      .patch('/configuracion-fiscal')
      .send({ codActividad: '99999' })
      .expect(422);
    await admin
      .patch('/configuracion-fiscal')
      .send({
        razonSocial: 'EMPRESA DE PRUEBAS',
        nit: '0000-000000-000-0',
        nrc: '000000-0',
        codActividad: '45401',
        telefono: '0000-0000',
        correo: 'pruebas@example.com',
      })
      .expect(200);
    const datos = {
      tipoEstablecimiento: '01',
      codDepartamento: '02',
      codMunicipio: '14',
      codDistrito: '07',
    };
    await admin
      .put(`/configuracion-fiscal/sucursales/${sucursales[0]}`)
      .send({ ...datos, codigoMh: 'S001', codMunicipio: '35' })
      .expect(422);
    for (const [i, id] of sucursales.entries()) {
      await admin
        .put(`/configuracion-fiscal/sucursales/${id}`)
        .send({ ...datos, codigoMh: `S00${i + 1}` })
        .expect(200);
    }
    for (const [sucursalId, codigoMh] of [
      [sucursales[0], 'P002'],
      [sucursales[1], 'P001'],
    ]) {
      const r = await admin
        .post('/configuracion-fiscal/puntos-venta')
        .send({ sucursalId, codigoMh, nombre: 'Caja' })
        .expect(201);
      cajas.push((r.body as { id: number }).id);
    }
    await admin
      .post('/configuracion-fiscal/puntos-venta')
      .send({ sucursalId: sucursales[0], codigoMh: 'P002', nombre: 'Otra' })
      .expect(409);

    const lista = await admin
      .get('/configuracion-fiscal/sucursales')
      .expect(200);
    expect(lista.body).toHaveLength(sucursales.length);
    expect(lista.body).toContainEqual(
      expect.objectContaining({
        id: sucursales[0],
        codigoMh: 'S001',
        codDistrito: '07',
        ultimoNumero: null,
      }),
    );
  });

  it('una caja se renombra o se desactiva, y desactivada no vende', async () => {
    const r = await admin
      .post('/configuracion-fiscal/puntos-venta')
      .send({ sucursalId: sucursales[0], codigoMh: 'P009', nombre: 'Mal' })
      .expect(201);
    const { id } = r.body as { id: number };
    const ruta = `/configuracion-fiscal/puntos-venta/${id}`;
    await vendedor.patch(ruta).send({ activo: false }).expect(403);
    await admin.patch(ruta).send({ codigoMh: 'P008' }).expect(400);
    await admin.patch(ruta).send({ activo: null }).expect(422);
    await admin
      .patch('/configuracion-fiscal/puntos-venta/999999999')
      .send({ activo: false })
      .expect(404);
    const editada = await admin
      .patch(ruta)
      .send({ nombre: 'Cerrada', activo: false })
      .expect(200);
    expect(editada.body).toMatchObject({
      codigoMh: 'P009',
      nombre: 'Cerrada',
      activo: false,
    });
    const moto = await nuevaMoto();
    await admin
      .post('/ventas')
      .send({ ...cuerpo(moto.id), puntoVentaId: id })
      .expect(404);
  });

  it('el vendedor no configura ni factura', async () => {
    const municipios = '/configuracion-fiscal/catalogos/013';
    // Solo lee los códigos, para la dirección del cliente.
    for (const agente of [admin, vendedor]) {
      expect((await agente.get(municipios).expect(200)).body).toContainEqual(
        expect.objectContaining({ codigo: '14', grupo: '02' }),
      );
    }
    await admin.get('/configuracion-fiscal/catalogos/999').expect(404);
    await vendedor.get('/configuracion-fiscal').expect(403);
    await vendedor.get('/configuracion-fiscal/sucursales').expect(403);
    await vendedor.patch('/configuracion-fiscal').send({}).expect(403);
    await vendedor.post('/ventas').send({}).expect(403);
    await vendedor.get('/dte').expect(403);
  });
});

describe('factura de contado', () => {
  it('va de la venta al sello, el JSON y el PDF', async () => {
    const moto = await nuevaMoto();
    const venta = await vender(cuerpo(moto.id));
    expect(venta.total).toBe('1130.00');
    const antes = await ver(venta.dteId);
    expect(antes.estado).toBe('GENERADO');
    await admin.get(`/dte/${venta.dteId}/pdf`).expect(409);

    const dte = await procesar(venta.dteId);
    expect(dte.estado).toBe('SELLADO');
    expect(dte.numeroControl).toMatch(/^DTE-01-S001P001-\d{15}$/);
    expect(dte.selloRecepcion).toMatch(/^SIMULADO[0-9A-F]{32}$/);

    const recibido = simulador.recibidos.get(dte.codigoGeneracion)!;
    expect(recibido.documento).toMatchObject({
      receptor: null,
      emisor: {
        nit: '00000000000000',
        nrc: '0000000',
        nombre: 'EMPRESA DE PRUEBAS',
      },
      resumen: { totalPagar: 1130, totalIva: 130, condicionOperacion: 1 },
    });
    const [{ descripcion }] = recibido.documento.cuerpoDocumento as {
      descripcion: string;
    }[];
    for (const parte of ['Marca A', '2026', 'Rojo', moto.chasis, moto.motor]) {
      expect(descripcion).toContain(parte);
    }

    const json = await admin.get(`/dte/${venta.dteId}/json`).expect(200);
    const { firmaElectronica, selloRecibido, ...documento } =
      json.body as Record<string, unknown>;
    expect(documento).toEqual(recibido.documento);
    expect(selloRecibido).toBe(dte.selloRecepcion);
    expect(String(firmaElectronica).split('.')).toHaveLength(3);
    expect(json.headers['content-disposition']).toContain(
      `${dte.codigoGeneracion}.json`,
    );

    const pdf = await admin
      .get(`/dte/${venta.dteId}/pdf`)
      .responseType('blob')
      .expect(200);
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    const entregado = await admin
      .post(`/dte/${venta.dteId}/entregas`)
      .send({ medio: 'DESCARGA' })
      .expect(201);
    expect((entregado.body as DteDetalle).entregas).toHaveLength(1);
  });

  it('describe un electrodoméstico con marca, modelo y serie', async () => {
    const articulo = await prisma.articulo.create({
      data: {
        empresaId,
        sucursalId: sucursales[0],
        categoria: 'Cocina',
        nombre: `Cocina ${corrida}`,
        marca: 'Marca C',
        modelo: 'C-20',
        precio: '339.00',
        stock: 2,
      },
    });
    const datos = () => ({
      ...cuerpo(0, '339.00'),
      lineas: [{ articuloId: articulo.id, serie: 'sn-001' }],
    });
    const venta = await vender(datos());
    expect(venta.lineas[0].descripcion).toMatch(
      /marca Marca C, modelo C-20, serie SN-001$/,
    );
    await admin.post('/ventas').send(datos()).expect(409);
    const { stock } = await prisma.articulo.findUniqueOrThrow({
      where: { id: articulo.id },
    });
    expect(stock).toBe(1);
    await admin.delete(`/articulos/${articulo.id}`).expect(409);
    expect((await procesar(venta.dteId)).estado).toBe('SELLADO');
  });

  it('no acepta datos incompletos ni pagos que no cuadran', async () => {
    const sinColor = await nuevaMoto('1130.00', null);
    await admin.post('/ventas').send(cuerpo(sinColor.id)).expect(422);
    const moto = await nuevaMoto();
    await admin.post('/ventas').send(cuerpo(moto.id, '1129.99')).expect(422);
    // De otra sucursal que la caja.
    const ajena = await nuevaMoto('1130.00', 'Azul', 1);
    await admin.post('/ventas').send(cuerpo(ajena.id)).expect(409);
  });

  it('identifica al cliente solo desde $25,000', async () => {
    const cara = await nuevaMoto('25000.00');
    const sinCliente = await admin
      .post('/ventas')
      .send(cuerpo(cara.id, '25000.00'))
      .expect(422);
    expect(sinCliente.text).toContain('receptor');
    const cliente = await prisma.cliente.create({
      data: {
        empresaId,
        sucursalId: sucursales[0],
        nombre: `Cliente ${corrida}`,
        dui: `${String(Date.now()).slice(-8)}-0`,
      },
    });
    const venta = await vender({
      ...cuerpo(cara.id, '25000.00'),
      clienteId: cliente.id,
    });
    expect((await procesar(venta.dteId)).estado).toBe('SELLADO');
    await vender(cuerpo((await nuevaMoto('24999.99')).id, '24999.99'));
  });
});

describe('sin duplicados', () => {
  it('el doble clic crea una venta y una factura', async () => {
    const datos = cuerpo((await nuevaMoto()).id);
    const respuestas = await Promise.all(
      [1, 2, 3].map(() => admin.post('/ventas').send(datos)),
    );
    expect(respuestas.map((r) => r.status)).toEqual([201, 201, 201]);
    const ids = respuestas.map((r) => (r.body as VentaRespuesta).id);
    expect(new Set(ids).size).toBe(1);
    expect(await prisma.dte.count({ where: { ventaId: ids[0] } })).toBe(1);
  });

  it('dos cajas a la vez no repiten ni saltan números', async () => {
    const motos = await Promise.all(
      Array.from({ length: 10 }, () => nuevaMoto()),
    );
    const ventas = await Promise.all(
      motos.map((m, i) => vender(cuerpo(m.id, '1130.00', i % 2))),
    );
    const numeros = (await Promise.all(ventas.map((v) => ver(v.dteId))))
      .map((d) => Number(d.numeroControl!.slice(-15)))
      .sort((a, b) => a - b);
    expect(numeros).toEqual(numeros.map((_, i) => numeros[0] + i));
  });

  it('dos procesos de la cola envían una sola vez', async () => {
    await cola.procesarPendientes();
    const venta = await vender();
    const antes = envios();
    await Promise.all([1, 2, 3].map(() => cola.procesarPendientes()));
    expect(envios() - antes).toBe(1);
    expect((await ver(venta.dteId)).estado).toBe('SELLADO');
  });

  it('sigue la numeración de otro sistema y no la baja', async () => {
    const poner = (ultimoNumero: number) =>
      admin.put(`/configuracion-fiscal/sucursales/${sucursales[1]}`).send({
        codigoMh: 'S002',
        tipoEstablecimiento: '01',
        codDepartamento: '02',
        codMunicipio: '14',
        codDistrito: '07',
        ultimoNumero,
      });
    await poner(500).expect(200);
    const moto = await nuevaMoto('1130.00', 'Rojo', 1);
    const venta = await vender(cuerpo(moto.id, '1130.00', 2));
    expect((await ver(venta.dteId)).numeroControl).toBe(
      'DTE-01-S002P001-000000000000501',
    );
    const lista = await admin.get('/configuracion-fiscal/sucursales');
    expect(lista.body).toContainEqual(
      expect.objectContaining({ id: sucursales[1], ultimoNumero: 501 }),
    );
    await poner(500).expect(409);
  });
});

describe('cuando Hacienda falla', () => {
  beforeEach(async () => {
    await cola.procesarPendientes();
    simulador.fallos.length = 0;
  });

  it('si el sello se pierde, consulta y no reenvía', async () => {
    const { dteId } = await vender();
    const antes = envios();
    simulador.fallar('sello-perdido');
    expect((await procesar(dteId)).estado).toBe('INCIERTO');
    const dte = await procesar(dteId);
    expect(dte.estado).toBe('SELLADO');
    expect(dte.transmisiones.map((t) => t.accion)).toEqual([
      'ENVIO',
      'CONSULTA',
    ]);
    expect(envios() - antes).toBe(1);
  });

  it('si no llegó, consulta y luego reenvía', async () => {
    const { dteId } = await vender();
    simulador.fallar('error-500');
    expect((await procesar(dteId)).estado).toBe('INCIERTO');
    const dte = await procesar(dteId);
    expect(dte.estado).toBe('SELLADO');
    expect(dte.transmisiones.map((t) => t.accion)).toEqual([
      'ENVIO',
      'CONSULTA',
      'ENVIO',
    ]);
  });

  it('al tercer intento queda en contingencia y sigue cada 15 minutos', async () => {
    const { dteId } = await vender();
    simulador.fallar('sin-respuesta', 3);
    await procesar(dteId);
    await procesar(dteId);
    expect((await procesar(dteId)).estado).toBe('CONTINGENCIA');
    const antes = simulador.llamadas.length;
    await cola.procesarPendientes();
    expect(simulador.llamadas.length).toBe(antes);
    const { proximoIntentoEn } = await prisma.dte.findUniqueOrThrow({
      where: { id: dteId! },
    });
    const minutos = (proximoIntentoEn!.getTime() - Date.now()) / 60_000;
    expect(minutos).toBeGreaterThan(14);
    expect(minutos).toBeLessThanOrEqual(15);

    await admin.post(`/dte/${dteId}/reintentar`).expect(201);
    expect((await procesar(dteId)).estado).toBe('SELLADO');
    await admin.post(`/dte/${dteId}/reintentar`).expect(409);
  });

  it('retoma un envío que se cortó con el servidor', async () => {
    const { dteId } = await vender();
    simulador.fallar('sello-perdido');
    await procesar(dteId);
    await prisma.dte.update({
      where: { id: dteId! },
      data: { estado: 'TRANSMITIENDO' },
    });
    const antes = envios();
    expect((await procesar(dteId)).estado).toBe('SELLADO');
    expect(envios()).toBe(antes);
  });

  it('un rechazo se corrige con el mismo código y número', async () => {
    const { dteId } = await vender();
    simulador.fallar('rechazo');
    const rechazado = await procesar(dteId);
    expect(rechazado.estado).toBe('RECHAZADO');
    expect(rechazado.ultimoError).toContain('rechazo programado');

    await admin
      .patch('/configuracion-fiscal')
      .send({ nombreComercial: 'Nombre corregido' })
      .expect(200);
    await admin.post(`/dte/${dteId}/reintentar`).expect(201);
    const dte = await procesar(dteId);
    expect(dte.estado).toBe('SELLADO');
    expect(dte.codigoGeneracion).toBe(rechazado.codigoGeneracion);
    expect(dte.numeroControl).toBe(rechazado.numeroControl);
    expect(
      simulador.recibidos.get(dte.codigoGeneracion)!.documento,
    ).toMatchObject({ emisor: { nombreComercial: 'Nombre corregido' } });
  });

  it('renueva el token vencido y acepta observaciones', async () => {
    const primera = await vender();
    simulador.fallar('token-vencido');
    expect((await procesar(primera.dteId)).estado).toBe('SELLADO');
    const segunda = await vender();
    simulador.fallar('observado');
    expect(await procesar(segunda.dteId)).toMatchObject({
      estado: 'SELLADO',
      observado: true,
    });
  });

  it('si el firmador está caído, espera sin perder la venta', async () => {
    const { dteId } = await vender();
    process.env.DTE_FIRMADOR_URL = 'http://127.0.0.1:9';
    const dte = await procesar(dteId);
    process.env.DTE_FIRMADOR_URL = simulador.url;
    expect(dte).toMatchObject({
      estado: 'GENERADO',
      ultimoError: 'El firmador no responde',
    });
    expect((await procesar(dteId)).estado).toBe('SELLADO');
  });
});

describe('crédito fiscal, notas y remisión', () => {
  const documento = (codigo: string) =>
    simulador.recibidos.get(codigo)!.documento;
  const nuevoCliente = async (extra: object = {}) => {
    const r = await admin
      .post('/clientes')
      .send({
        nombre: `Contribuyente ${corrida}`,
        sucursalId: sucursales[0],
        nit: '0000-000000-000-1',
        nrc: '000001-1',
        codActividad: '45401',
        codDepartamento: '02',
        codMunicipio: '14',
        codDistrito: '07',
        direccionCasa: 'Calle inventada 2',
        correo: 'cliente@example.com',
        ...extra,
      })
      .expect(201);
    return (r.body as { id: number }).id;
  };
  const venderCcf = async (precio = '2799.00') => {
    const moto = await nuevaMoto(precio);
    const venta = await vender({
      ...cuerpo(moto.id, precio),
      tipoDocumento: '03',
      clienteId: await nuevoCliente(),
    });
    return procesar(venta.dteId);
  };
  const nota = (
    ccf: number,
    monto: string,
    tipo: '05' | '06' = '05',
    claveIdempotencia: string = randomUUID(),
  ) =>
    admin.post(`/dte/${ccf}/notas`).send({
      claveIdempotencia,
      tipo,
      lineas: [{ item: 1, monto, motivo: 'Descuento posterior' }],
    });
  const remitir = (datos: object) =>
    admin.post('/dte/remisiones').send({
      claveIdempotencia: randomUUID(),
      puntoVentaId: cajas[0],
      ...datos,
    });
  const idDe = (r: { body: unknown; status: number; text: string }) => {
    expect(r.status, r.text).toBe(201);
    return (r.body as DteDetalle).id;
  };

  beforeEach(async () => {
    await cola.procesarPendientes();
    simulador.fallos.length = 0;
  });

  it('el crédito fiscal lleva el precio sin IVA y el mismo total', async () => {
    const dte = await venderCcf();
    expect(dte.estado, dte.ultimoError ?? '').toBe('SELLADO');
    expect(dte.numeroControl).toMatch(/^DTE-03-S001P001-/);
    expect(documento(dte.codigoGeneracion)).toMatchObject({
      receptor: { nit: '00000000000001', nrc: '0000011' },
      cuerpoDocumento: [{ precioUni: 2476.99115044, tributos: ['20'] }],
      resumen: {
        totalGravada: 2476.99,
        tributos: [{ codigo: '20', valor: 322.01 }],
        totalPagar: 2799,
      },
    });
  });

  it('sin los datos del contribuyente no se vende', async () => {
    const moto = await nuevaMoto();
    const datos = { ...cuerpo(moto.id), tipoDocumento: '03' };
    await admin.post('/ventas').send(datos).expect(422);
    const clienteId = await nuevoCliente({ nrc: null, correo: null });
    const r = await admin.post('/ventas').send({ ...datos, clienteId });
    expect(r.status).toBe(422);
    expect(r.text).toContain('NRC, correo');
    const { estado } = await prisma.moto.findUniqueOrThrow({
      where: { id: moto.id },
    });
    expect(estado).toBe('DISPONIBLE');
  });

  it('el cliente se valida con los catálogos', async () => {
    const id = await nuevoCliente();
    const editar = (datos: object) =>
      admin.patch(`/clientes/${id}`).send(datos);
    await editar({ codActividad: '99999' }).expect(422);
    await editar({ codDistrito: null }).expect(422);
    await editar({ codMunicipio: '35' }).expect(422);
    await editar({ nrc: 'ABC' }).expect(400);
    await editar({ nombreComercial: 'Tienda' }).expect(200);
  });

  it('las notas ajustan el crédito fiscal sin pasar de su total', async () => {
    const ccf = await venderCcf();
    const primera = await procesar(idDe(await nota(ccf.id, '799.00')));
    expect(primera.estado, primera.ultimoError ?? '').toBe('SELLADO');
    expect(primera.numeroControl).toMatch(/^DTE-05-/);
    expect(primera.relacionados).toEqual([
      {
        dteId: ccf.id,
        tipoDocumento: '03',
        numeroDocumento: ccf.codigoGeneracion,
      },
    ]);
    expect(documento(primera.codigoGeneracion)).toMatchObject({
      receptor: { tipoDocumento: '36', numDocumento: '00000000000001' },
      cuerpoDocumento: [{ numeroDocumento: ccf.codigoGeneracion }],
      resumen: { totalGravada: 707.08, totalPagar: 799 },
    });

    const excedida = await nota(ccf.id, '2000.01');
    expect(excedida.status).toBe(422);
    expect(excedida.text).toContain('Quedan 1769.91 sin IVA');
    // Lo que falta, exacto, sí cabe; después ya no queda nada.
    idDe(await nota(ccf.id, '2000.00'));
    await nota(ccf.id, '0.02').expect(422);

    const debito = await procesar(idDe(await nota(ccf.id, '50.00', '06')));
    expect(debito.estado, debito.ultimoError ?? '').toBe('SELLADO');
    expect(debito.numeroControl).toMatch(/^DTE-06-/);
  });

  it('dos notas a la vez no pasan del total, y repetir no duplica', async () => {
    const ccf = await venderCcf('1130.00');
    const estados = (
      await Promise.all([1, 2, 3].map(() => nota(ccf.id, '700.00')))
    ).map((r) => r.status);
    expect(estados.sort((a, b) => a - b)).toEqual([201, 422, 422]);

    const clave = randomUUID();
    const repetidas = await Promise.all(
      [1, 2, 3].map(() => nota(ccf.id, '10.00', '05', clave)),
    );
    expect(new Set(repetidas.map(idDe)).size).toBe(1);
    await nota(ccf.id, '10.00', '06', clave).expect(409);
  });

  it('no hay notas sobre Facturas, sin sello ni después de 3 meses', async () => {
    const factura = await procesar((await vender()).dteId);
    await nota(factura.id, '10.00').expect(422);

    const moto = await nuevaMoto();
    const pendiente = await vender({
      ...cuerpo(moto.id),
      tipoDocumento: '03',
      clienteId: await nuevoCliente(),
    });
    await nota(pendiente.dteId!, '10.00').expect(409);
    // Se envejece antes del sello: después ya no se puede editar.
    const hace = (meses: number, dias: number) => {
      const hoy = new Date(
        new Date().toLocaleDateString('en-CA', {
          timeZone: 'America/El_Salvador',
        }),
      );
      hoy.setUTCMonth(hoy.getUTCMonth() - meses, hoy.getUTCDate() - dias);
      return hoy;
    };
    await prisma.dte.update({
      where: { id: pendiente.dteId! },
      data: { fechaEmision: hace(3, 5) },
    });
    await procesar(pendiente.dteId);
    const vieja = await nota(pendiente.dteId!, '10.00');
    expect(vieja.status).toBe(422);
    expect(vieja.text).toContain('3 meses');
  });

  it('una nota rechazada se corrige y vuelve a revisar el saldo', async () => {
    const ccf = await venderCcf('1130.00');
    const id = idDe(await nota(ccf.id, '1000.00'));
    simulador.fallar('rechazo');
    const rechazada = await procesar(id);
    expect(rechazada.estado).toBe('RECHAZADO');
    // Rechazada no ocupa saldo, pero si otra lo usa ya no puede volver.
    const otra = idDe(await nota(ccf.id, '500.00'));
    await admin.post(`/dte/${id}/reintentar`).expect(422);
    simulador.fallar('rechazo');
    await procesar(otra);
    await admin.post(`/dte/${id}/reintentar`).expect(201);
    const dte = await procesar(id);
    expect(dte.estado, dte.ultimoError ?? '').toBe('SELLADO');
    expect(dte.codigoGeneracion).toBe(rechazada.codigoGeneracion);
  });

  it('remite una venta una sola vez, sin mover el inventario', async () => {
    const ccf = await venderCcf();
    const remision = await procesar(
      idDe(await remitir({ dteId: ccf.id, titulo: '02' })),
    );
    expect(remision.estado, remision.ultimoError ?? '').toBe('SELLADO');
    expect(documento(remision.codigoGeneracion)).toMatchObject({
      receptor: { numDocumento: '00000000000001', bienTitulo: '02' },
      documentoRelacionado: [{ numeroDocumento: ccf.codigoGeneracion }],
      resumen: { montoTotalOperacion: 2799 },
    });
    await remitir({ dteId: ccf.id, titulo: '02' }).expect(409);
  });

  it('remite una Factura con el DUI, y corrige los datos si la rechazan', async () => {
    const clienteId = await nuevoCliente({
      nit: null,
      nrc: null,
      dui: `${String(Date.now()).slice(-8)}-1`,
    });
    const venta = await vender({
      ...cuerpo((await nuevaMoto()).id),
      clienteId,
    });
    await procesar(venta.dteId);
    const id = idDe(await remitir({ dteId: venta.dteId, titulo: '02' }));
    simulador.fallar('rechazo');
    await procesar(id);
    await admin
      .patch(`/clientes/${clienteId}`)
      .send({ nombre: 'Nombre corregido' })
      .expect(200);
    await admin.post(`/dte/${id}/reintentar`).expect(201);
    const dte = await procesar(id);
    expect(dte.estado, dte.ultimoError ?? '').toBe('SELLADO');
    expect(documento(dte.codigoGeneracion)).toMatchObject({
      receptor: { tipoDocumento: '13', nombre: 'Nombre corregido' },
      cuerpoDocumento: [{ precioUni: 1000 }],
      resumen: { montoTotalOperacion: 1130 },
    });
  });

  it('traslada una moto a otra sucursal', async () => {
    const moto = await nuevaMoto();
    const datos = { titulo: '04', lineas: [{ motoId: moto.id }] };
    await remitir(datos).expect(422);
    await remitir({ ...datos, sucursalDestinoId: sucursales[0] }).expect(400);
    await remitir({
      ...datos,
      titulo: '99',
      sucursalDestinoId: sucursales[1],
    }).expect(422);
    const dte = await procesar(
      idDe(await remitir({ ...datos, sucursalDestinoId: sucursales[1] })),
    );
    expect(dte.estado, dte.ultimoError ?? '').toBe('SELLADO');
    expect(documento(dte.codigoGeneracion)).toMatchObject({
      receptor: { numDocumento: '00000000000000', bienTitulo: '04' },
      documentoRelacionado: null,
    });
    expect(
      await prisma.moto.findUniqueOrThrow({ where: { id: moto.id } }),
    ).toMatchObject({ estado: 'DISPONIBLE', sucursalId: sucursales[0] });
  });

  it('cada tipo tiene su PDF', async () => {
    const { body } = await admin.get('/dte?estado=SELLADO&porPagina=100');
    const datos = (body as { datos: DteDetalle[] }).datos;
    for (const tipo of ['01', '03', '04', '05', '06']) {
      const dte = datos.find((d) => d.numeroControl!.startsWith(`DTE-${tipo}`));
      const pdf = await admin
        .get(`/dte/${dte!.id}/pdf`)
        .responseType('blob')
        .expect(200);
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    }
  });
});

const PERSONA = {
  nombre: 'Persona de prueba',
  tipoDocumento: '13',
  documento: '00000000-0',
};
const datosInvalidar = (extra: object = {}) => ({
  claveIdempotencia: randomUUID(),
  tipo: 2,
  motivo: 'Se rescinde la venta',
  responsable: PERSONA,
  solicita: { ...PERSONA, nombre: 'Cliente que lo pide' },
  ...extra,
});
const invalidar = (id: number | null, extra: object = {}) =>
  admin.post(`/dte/${id}/invalidacion`).send(datosInvalidar(extra));
const reemplazar = (id: number | null) =>
  admin.post(`/dte/${id}/reemplazo`).send({ claveIdempotencia: randomUUID() });
const evento = async (id: number) =>
  (await admin.get(`/dte/eventos/${id}`).expect(200)).body as EventoDetalle;
async function procesarEvento(id: number) {
  await prisma.dteEvento.updateMany({
    where: { id, proximoIntentoEn: { not: null } },
    data: { proximoIntentoEn: new Date(0) },
  });
  await cola.procesarPendientes();
  return evento(id);
}
const limpiar = async () => {
  await cola.procesarPendientes();
  simulador.fallos.length = 0;
};
const venderSellada = async (datos?: object) =>
  procesar((await vender(datos)).dteId);
async function contribuyente(nombre = `Empresa ${corrida}`) {
  const r = await admin
    .post('/clientes')
    .send({
      nombre,
      sucursalId: sucursales[0],
      nit: '0000-000000-000-1',
      nrc: '000001-1',
      codActividad: '45401',
      codDepartamento: '02',
      codMunicipio: '14',
      codDistrito: '07',
      direccionCasa: 'Calle inventada 2',
      correo: 'cliente@example.com',
    })
    .expect(201);
  return (r.body as { id: number }).id;
}
const venderCredito = async (clienteId: number) =>
  venderSellada({
    ...cuerpo((await nuevaMoto()).id),
    tipoDocumento: '03',
    clienteId,
  });

describe('invalidación', () => {
  beforeEach(limpiar);

  it('rescinde una Factura y deja registro de quién', async () => {
    const dte = await venderSellada();
    const datos = datosInvalidar();
    const r = await admin.post(`/dte/${dte.id}/invalidacion`).send(datos);
    expect(r.status, r.text).toBe(201);
    const { id } = r.body as EventoDetalle;
    // Mientras Hacienda no selle el evento, el documento vale.
    expect((await ver(dte.id)).estado).toBe('SELLADO');
    const repetido = await admin
      .post(`/dte/${dte.id}/invalidacion`)
      .send(datos)
      .expect(201);
    expect((repetido.body as EventoDetalle).id).toBe(id);
    await invalidar(dte.id).expect(409);

    const sellado = await procesarEvento(id);
    expect(sellado).toMatchObject({
      estado: 'SELLADO',
      usuario: `admin-${corrida}`,
      responsable: PERSONA.nombre,
      solicita: 'Cliente que lo pide',
      documentos: [{ dteId: dte.id, estado: 'INVALIDADO', reemplazoId: null }],
    });
    expect(simulador.invalidados.get(dte.codigoGeneracion)).toMatchObject({
      documento: { selloRecibido: dte.selloRecepcion, codigoGeneracionR: null },
      motivo: { tipoAnulacion: 2, numDocResponsable: '000000000' },
    });
    expect((await ver(dte.id)).eventos).toHaveLength(1);
    const auditoria = await prisma.auditoria.findFirst({
      where: { accion: 'dte.invalidar', entidadId: dte.id },
      include: { usuario: true },
    });
    expect(auditoria?.usuario?.usuario).toBe(`admin-${corrida}`);
    // La venta y la moto no cambian.
    const { ventaId } = await ver(dte.id);
    expect(
      await prisma.venta.findUnique({ where: { id: ventaId! } }),
    ).toMatchObject({ estado: 'VIGENTE' });

    for (const ruta of [`/dte/eventos/${id}`, `/dte/${dte.id}`]) {
      const pdf = await admin
        .get(`${ruta}/pdf`)
        .responseType('blob')
        .expect(200);
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      await admin.get(`${ruta}/json`).expect(200);
    }
    await invalidar(dte.id).expect(409);
  });

  it('por error exige antes el reemplazo con sello', async () => {
    const clienteId = await contribuyente('Nombre mal escrito');
    const original = await venderCredito(clienteId);
    const sin = await invalidar(original.id, { tipo: 1 });
    expect(sin.status).toBe(409);
    expect(sin.text).toContain('Primero emite');

    await admin
      .patch(`/clientes/${clienteId}`)
      .send({ nombre: 'Nombre Correcto' })
      .expect(200);
    const nuevo = await reemplazar(original.id);
    expect(nuevo.status, nuevo.text).toBe(201);
    const { id } = nuevo.body as DteDetalle;
    await reemplazar(original.id).expect(409);
    await invalidar(original.id, { tipo: 1 }).expect(409);
    const reemplazo = await procesar(id);
    expect(reemplazo).toMatchObject({
      estado: 'SELLADO',
      reemplazaAId: original.id,
    });
    expect(reemplazo.numeroControl).not.toBe(original.numeroControl);
    expect(
      simulador.recibidos.get(reemplazo.codigoGeneracion)!.documento,
    ).toMatchObject({ receptor: { nombre: 'Nombre Correcto' } });
    // Con un reemplazo vigente no se puede decir que se rescindió.
    await invalidar(original.id).expect(409);

    const r = await invalidar(original.id, { tipo: 1 }).expect(201);
    const sellado = await procesarEvento((r.body as EventoDetalle).id);
    expect(sellado.estado, sellado.ultimoError ?? '').toBe('SELLADO');
    const vigentes = await prisma.dte.findMany({
      where: { ventaId: original.ventaId, esVigente: true },
    });
    expect(vigentes.map((d) => d.id)).toEqual([id]);
  });

  it('un crédito fiscal con notas espera; la nota no lleva reemplazo', async () => {
    const ccf = await venderCredito(await contribuyente());
    const nota = await admin.post(`/dte/${ccf.id}/notas`).send({
      claveIdempotencia: randomUUID(),
      tipo: '05',
      lineas: [{ item: 1, monto: '100.00', motivo: 'Descuento posterior' }],
    });
    const { id: notaId } = nota.body as DteDetalle;
    await procesar(notaId);
    const conNota = await invalidar(ccf.id);
    expect(conNota.status).toBe(409);
    expect(conNota.text).toContain('notas vigentes');

    await reemplazar(notaId).expect(422);
    const deNota = await invalidar(notaId, { tipo: 1 }).expect(201);
    // Mientras se invalida la nota, no se emite nada sobre ella.
    expect(
      (await procesarEvento((deNota.body as EventoDetalle).id)).estado,
    ).toBe('SELLADO');
    const deCcf = await invalidar(ccf.id).expect(201);
    await admin
      .post(`/dte/${ccf.id}/notas`)
      .send({
        claveIdempotencia: randomUUID(),
        tipo: '05',
        lineas: [{ item: 1, monto: '1.00', motivo: 'Tardía' }],
      })
      .expect(409);
    expect(
      (await procesarEvento((deCcf.body as EventoDetalle).id)).estado,
    ).toBe('SELLADO');
  });

  it('reemplaza una nota de remisión', async () => {
    const dte = await venderSellada({
      ...cuerpo((await nuevaMoto()).id),
      clienteId: await contribuyente(),
    });
    const r = await admin.post('/dte/remisiones').send({
      claveIdempotencia: randomUUID(),
      puntoVentaId: cajas[0],
      titulo: '02',
      dteId: dte.id,
    });
    expect(r.status, r.text).toBe(201);
    const remision = await procesar((r.body as DteDetalle).id);
    const nuevo = await reemplazar(remision.id);
    expect(nuevo.status, nuevo.text).toBe(201);
    const reemplazo = await procesar((nuevo.body as DteDetalle).id);
    expect(reemplazo.estado, reemplazo.ultimoError ?? '').toBe('SELLADO');
    const e = await invalidar(remision.id, { tipo: 3 }).expect(201);
    expect((await procesarEvento((e.body as EventoDetalle).id)).estado).toBe(
      'SELLADO',
    );
  });

  it('respeta el plazo, los datos de las personas y el permiso', async () => {
    const dte = await venderSellada();
    await vendedor
      .post(`/dte/${dte.id}/invalidacion`)
      .send(datosInvalidar())
      .expect(403);
    await vendedor.post(`/dte/${dte.id}/reemplazo`).send({}).expect(403);
    await invalidar(dte.id, { responsable: undefined }).expect(400);
    await invalidar(dte.id, {
      solicita: { ...PERSONA, documento: '12345' },
    }).expect(422);
    await invalidar(dte.id, {
      solicita: { ...PERSONA, tipoDocumento: '99' },
    }).expect(422);

    const viejo = await prisma.dte.findUniqueOrThrow({ where: { id: dte.id } });
    const { id: _, ...copia } = viejo;
    const vencido = await prisma.dte.create({
      data: {
        ...copia,
        respuesta: {},
        ventaId: null,
        codigoGeneracion: randomUUID(),
        claveIdempotencia: randomUUID(),
        numeroControl: 'DTE-01-S001P001-000000900000001',
        fechaEmision: new Date('2026-01-05'),
        selladoEn: new Date('2026-01-05T12:00:00Z'),
      },
    });
    const r = await invalidar(vencido.id);
    expect(r.status).toBe(422);
    expect(r.text).toContain('venció el 2026-04-05');
  });

  it('un rechazo deja el documento vigente y se puede repetir', async () => {
    const dte = await venderSellada();
    simulador.fallar('rechazo');
    const primero = await invalidar(dte.id).expect(201);
    const rechazado = await procesarEvento((primero.body as EventoDetalle).id);
    expect(rechazado.estado).toBe('RECHAZADO');
    expect((await ver(dte.id)).estado).toBe('SELLADO');
    const segundo = await invalidar(dte.id).expect(201);
    expect(
      (await procesarEvento((segundo.body as EventoDetalle).id)).estado,
    ).toBe('SELLADO');
  });

  it('sin respuesta reenvía el mismo; si se perdió el sello, lo avisa', async () => {
    const dte = await venderSellada();
    simulador.fallar('sin-respuesta');
    const r = await invalidar(dte.id).expect(201);
    const { id } = r.body as EventoDetalle;
    expect((await procesarEvento(id)).estado).toBe('INCIERTO');
    expect((await procesarEvento(id)).estado).toBe('SELLADO');

    const otro = await venderSellada();
    simulador.fallar('sello-perdido');
    const r2 = await invalidar(otro.id).expect(201);
    const perdido = (r2.body as EventoDetalle).id;
    await procesarEvento(perdido);
    const duda = await procesarEvento(perdido);
    expect(duda.estado).toBe('INCIERTO');
    expect(duda.ultimoError).toContain('Revísalo en su portal');
    await invalidar(otro.id).expect(409);
  });
});

describe('contingencia', () => {
  beforeEach(limpiar);
  const abrir = (extra: object = {}) =>
    admin.post('/dte/contingencias').send({
      claveIdempotencia: randomUUID(),
      puntoVentaId: cajas[0],
      tipo: 1,
      ...extra,
    });
  const abierta = async () => {
    const r = await abrir();
    expect(r.status, r.text).toBe(201);
    return (r.body as EventoDetalle).id;
  };
  const cerrar = (id: number) =>
    admin
      .post(`/dte/contingencias/${id}/cerrar`)
      .send({ responsable: PERSONA });

  it('entrega sin sello, informa el evento y luego envía', async () => {
    const id = await abierta();
    await abrir().expect(409);
    const antes = envios();
    const venta = await vender();
    const otra = await vender(cuerpo((await nuevaMoto()).id, '1130.00', 1));
    const dte = await procesar(venta.dteId);
    expect(dte).toMatchObject({ estado: 'CONTINGENCIA', tipoContingencia: 1 });
    // La otra caja sigue normal.
    expect((await ver(otra.dteId)).estado).toBe('SELLADO');
    expect(envios() - antes).toBe(1);

    const json = await admin.get(`/dte/${dte.id}/json`).expect(200);
    expect(json.body).toMatchObject({
      identificacion: {
        tipoModelo: 2,
        tipoOperacion: 2,
        tipoContingencia: 1,
        motivoContin: null,
      },
    });
    expect(json.body).not.toHaveProperty('selloRecibido');
    await admin.get(`/dte/${dte.id}/pdf`).expect(200);
    await admin.post(`/dte/${dte.id}/reintentar`).expect(409);
    await admin.delete(`/dte/contingencias/${id}`).expect(409);

    const { documento, documentoFirmado } = await prisma.dte.findUniqueOrThrow({
      where: { id: dte.id },
    });
    const cerrado = await cerrar(id);
    expect(cerrado.status, cerrado.text).toBe(201);
    expect((await procesarEvento(id)).estado).toBe('SELLADO');
    expect((await ver(dte.id)).estado).toBe('SELLADO');
    // Lo que recibió Hacienda es lo mismo que recibió el cliente.
    expect(
      await prisma.dte.findUniqueOrThrow({ where: { id: dte.id } }),
    ).toMatchObject({ documento, documentoFirmado });
    await cerrar(id).expect(409);
    expect((await venderSellada()).tipoContingencia).toBeNull();
  });

  it('no se cierra si Hacienda no responde, ni si está vacía', async () => {
    const id = await abierta();
    process.env.DTE_SIMULADOR_URL = 'http://127.0.0.1:9';
    const r = await cerrar(id);
    process.env.DTE_SIMULADOR_URL = simulador.url;
    expect(r.status).toBe(503);
    expect((await evento(id)).fin).toBeNull();
    await cerrar(id).expect(409);
    await vendedor.delete(`/dte/contingencias/${id}`).expect(403);
    await admin.delete(`/dte/contingencias/${id}`).expect(204);
    await admin.get(`/dte/eventos/${id}`).expect(404);
  });

  it('se lleva lo que no salió, y no lo que pudo llegar', async () => {
    // Uno no salió porque Hacienda ni siquiera dejó iniciar sesión.
    const detenido = await vender();
    process.env.DTE_SIMULADOR_URL = 'http://127.0.0.1:9';
    for (let i = 0; i < 3; i++) {
      app.get(HaciendaCliente)['token'] = undefined;
      expect((await procesar(detenido.dteId)).estado).toBe('FIRMADO');
    }
    process.env.DTE_SIMULADOR_URL = simulador.url;
    const dudoso = await vender();
    simulador.fallar('sello-perdido');
    expect((await procesar(dudoso.dteId)).estado).toBe('INCIERTO');

    const id = await abierta();
    expect((await evento(id)).documentos.map((d) => d.dteId)).toEqual([
      detenido.dteId,
    ]);
    const { codigoGeneracion } = await ver(detenido.dteId);
    expect((await procesar(detenido.dteId)).estado).toBe('CONTINGENCIA');
    expect(await procesar(dudoso.dteId)).toMatchObject({
      estado: 'SELLADO',
      tipoContingencia: null,
    });
    await cerrar(id).expect(201);
    expect((await procesarEvento(id)).estado).toBe('SELLADO');
    expect(await ver(detenido.dteId)).toMatchObject({
      estado: 'SELLADO',
      codigoGeneracion,
    });
  });

  it('un evento rechazado se corrige; con el sello perdido, sigue', async () => {
    const id = await abierta();
    const { dteId } = await vender();
    await procesar(dteId);
    await cerrar(id).expect(201);
    simulador.fallar('rechazo');
    const rechazado = await procesarEvento(id);
    expect(rechazado.estado).toBe('RECHAZADO');
    await cerrar(id).expect(201);
    simulador.fallar('sello-perdido');
    const incierto = await procesarEvento(id);
    expect(incierto.estado).toBe('INCIERTO');
    expect(incierto.fin).toBe(rechazado.fin);
    expect((await ver(dteId)).estado).toBe('CONTINGENCIA');
    expect((await procesarEvento(id)).estado).toBe('INCIERTO');
    expect((await procesar(dteId)).estado).toBe('SELLADO');
  });

  it('un documento rechazado puede entrar, con su número y hora', async () => {
    const { dteId } = await vender();
    simulador.fallar('rechazo');
    const rechazado = await procesar(dteId);
    const id = await abierta();
    await admin.post(`/dte/${dteId}/reintentar`).expect(201);
    const dte = await procesar(dteId);
    expect(dte).toMatchObject({
      estado: 'CONTINGENCIA',
      numeroControl: rechazado.numeroControl,
    });
    await cerrar(id).expect(201);
    await procesarEvento(id);
    const final = await ver(dteId);
    expect(final.estado, final.ultimoError ?? '').toBe('SELLADO');
  });

  it('vender mientras se cierra no deja documentos fuera del evento', async () => {
    const id = await abierta();
    await vender();
    const motos = await Promise.all([1, 2, 3, 4].map(() => nuevaMoto()));
    const [cierre, ...ventas] = await Promise.all([
      cerrar(id),
      ...motos.map((m) => vender(cuerpo(m.id))),
    ]);
    expect(cierre.status, cierre.text).toBe(201);
    await cola.procesarPendientes();
    await procesarEvento(id);
    for (const { dteId } of ventas) {
      const dte = await procesar(dteId);
      expect(dte.estado, dte.ultimoError ?? '').toBe('SELLADO');
    }
  });

  it('el motivo va solo con el tipo 5', async () => {
    await abrir({ tipo: 5 }).expect(422);
    await abrir({ motivo: 'No corresponde' }).expect(422);
    const r = await abrir({ tipo: 5, motivo: 'Inundación' }).expect(201);
    const { id } = r.body as EventoDetalle;
    const { dteId } = await vender();
    await procesar(dteId);
    const json = await admin.get(`/dte/${dteId}/json`).expect(200);
    expect(json.body).toMatchObject({
      identificacion: { tipoContingencia: 5, motivoContin: 'Inundación' },
    });
    await cerrar(id).expect(201);
    expect((await procesarEvento(id)).estado).toBe('SELLADO');
  });
});

describe('retorno', () => {
  beforeEach(limpiar);

  it('se arma y se valida, pero no se guarda ni se envía', async () => {
    const dte = await venderSellada();
    const antes = simulador.llamadas.length;
    const lineas = [{ item: 1, monto: '113.00', motivo: 'Reembolso parcial' }];
    const borrador = (id: number, l: object[] = lineas) =>
      admin.post(`/dte/${id}/retorno/borrador`).send({ lineas: l });
    const r = await borrador(dte.id);
    expect(r.status, r.text).toBe(200);
    expect(r.body).toMatchObject({
      enviado: false,
      documento: {
        identificacion: { tipoEvento: '18' },
        documentoRelacionado: [
          { tipoDocumento: '01', codigoGeneracion: dte.codigoGeneracion },
        ],
        resumen: { totalPagar: 113, totalIva: 13 },
      },
    });
    expect(simulador.llamadas.length).toBe(antes);
    expect((await ver(dte.id)).eventos).toEqual([]);

    await borrador(dte.id, [{ ...lineas[0], monto: '1130.01' }]).expect(422);
    await borrador(dte.id, [...lineas, ...lineas]).expect(422);
    await borrador(dte.id, [{ ...lineas[0], item: 2 }]).expect(422);
    const ccf = await venderCredito(await contribuyente());
    await borrador(ccf.id).expect(422);
  });
});

describe('venta a crédito', () => {
  beforeAll(async () => {
    await prisma.configuracion.upsert({
      where: { empresaId },
      create: { empresaId },
      update: {},
    });
    await prisma.plan.create({
      data: {
        empresaId,
        nombre: 'Crédito',
        plazoMinimo: 4,
        plazoMaximo: 24,
        tasa: 3,
        primaMinimaPorcentaje: 0,
        moraPorcentaje: 5,
        gastosAdministrativos: 35,
      },
    });
  });
  beforeEach(limpiar);

  const config = (datos: object) =>
    admin.patch('/configuracion-fiscal').send(datos).expect(200);
  const doc = (codigo: string) => simulador.recibidos.get(codigo)!.documento;
  /** La base se conserva entre corridas y el DUI no se repite. */
  const nuevoDui = () => `${String(randomInt(1e8)).padStart(8, '0')}-0`;
  /** El ejemplo real: $2,799, prima $560, 12 meses y $35 de gastos. */
  const cotizar = async (prima = '560.00', clienteId?: number) => {
    const moto = await nuevaMoto('2799.00');
    const r = await admin.post('/cotizaciones').send({
      motoId: moto.id,
      prima,
      plazoMeses: 12,
      ...(clienteId
        ? { clienteId }
        : {
            cliente: {
              nombre: 'Persona Inventada',
              dui: nuevoDui(),
            },
          }),
    });
    expect(r.status, r.text).toBe(201);
    return { id: (r.body as { id: number }).id, motoId: moto.id };
  };
  const firmar = (id: number, extra: object = {}, quien = admin) =>
    quien.post(`/cotizaciones/${id}/firmar`).send(extra);
  const contrato = async (extra: object = { puntoVentaId: cajas[0] }) => {
    const r = await firmar((await cotizar()).id, extra);
    expect(r.status, r.text).toBe(201);
    return r.body as ContratoRespuesta;
  };
  const cobrar = (id: number, monto: string, extra: object = {}) =>
    admin.post(`/contratos/${id}/pagos`).send({
      claveIdempotencia: randomUUID(),
      monto,
      recibido: monto,
      puntoVentaId: cajas[0],
      ...extra,
    });
  const cobrado = async (...args: Parameters<typeof cobrar>) => {
    const r = await cobrar(...args);
    expect(r.status, r.text).toBe(201);
    return r.body as PagoRespuesta;
  };
  const vencer = (contratoId: number, numero = 1) =>
    prisma.cuota.updateMany({
      where: { contratoId, numero },
      data: { fechaVencimiento: sumarMeses(hoy(), -2) },
    });
  const invalidado = async (id: number) => {
    const r = await invalidar(id);
    expect(r.status, r.text).toBe(201);
    const e = await procesarEvento((r.body as EventoDetalle).id);
    expect(e.estado, e.ultimoError ?? '').toBe('SELLADO');
  };

  it('sin decidir el IVA de los gastos no se factura ni se firma', async () => {
    const { id, motoId } = await cotizar();
    const r = await firmar(id, { puntoVentaId: cajas[0] });
    expect(r.status).toBe(422);
    expect(r.text).toContain('si los gastos administrativos incluyen IVA');
    expect(await prisma.contrato.count({ where: { cotizacionId: id } })).toBe(
      0,
    );
    expect(await prisma.moto.findUnique({ where: { id: motoId } })).toEqual(
      expect.objectContaining({ estado: 'DISPONIBLE' }),
    );
  });

  it('factura el precio completo: la prima es un pago y lo demás, saldo', async () => {
    await config({ gastosIncluyenIva: true });
    const c = await contrato();
    expect(c.cuota).toBe('266.59');
    const dte = await procesar(c.dteId);
    expect(dte.estado, dte.ultimoError ?? '').toBe('SELLADO');
    expect(doc(dte.codigoGeneracion)).toMatchObject({
      identificacion: { tipoDte: '01' },
      cuerpoDocumento: [
        { tipoItem: 1, precioUni: 2799 },
        {
          tipoItem: 2,
          descripcion: 'Gastos administrativos',
          precioUni: 35,
          ivaItem: 4.02654867,
        },
      ],
      resumen: {
        condicionOperacion: 3,
        totalPagar: 2834,
        pagos: [
          { codigo: '01', montoPago: 560, plazo: null, periodo: null },
          { codigo: '13', montoPago: 2274, plazo: '02', periodo: 12 },
        ],
      },
    });
    // Otra petición no crea otra Factura.
    const otra = await admin
      .post(`/contratos/${c.id}/factura`)
      .send({ puntoVentaId: cajas[0] })
      .expect(200);
    expect((otra.body as ContratoRespuesta).dteId).toBe(c.dteId);
    expect(
      await prisma.dte.count({ where: { venta: { contratoId: c.id } } }),
    ).toBe(1);
  });

  it('si el IVA se suma a los gastos, se cobra al firmar', async () => {
    await config({ gastosIncluyenIva: false });
    const c = await contrato();
    await config({ gastosIncluyenIva: true });
    const dte = await procesar(c.dteId);
    expect(doc(dte.codigoGeneracion)).toMatchObject({
      resumen: {
        totalPagar: 2838.55,
        pagos: [{ montoPago: 564.55 }, { montoPago: 2274 }],
      },
    });
  });

  it('sin prima la condición es a crédito, con plazo y período', async () => {
    const r = await firmar((await cotizar('0.00')).id, {
      puntoVentaId: cajas[0],
    });
    expect(r.status, r.text).toBe(201);
    const dte = await procesar((r.body as ContratoRespuesta).dteId);
    expect(dte.estado, dte.ultimoError ?? '').toBe('SELLADO');
    expect(doc(dte.codigoGeneracion)).toMatchObject({
      resumen: {
        condicionOperacion: 2,
        totalPagar: 2834,
        pagos: [{ codigo: null, montoPago: 0, plazo: '02', periodo: 12 }],
      },
    });
  });

  it('el vendedor firma y cobra, pero no factura', async () => {
    const { id } = await cotizar();
    await firmar(id, { puntoVentaId: cajas[0] }, vendedor).expect(403);
    const r = await firmar(id, {}, vendedor).expect(201);
    const c = r.body as ContratoRespuesta;
    expect(c.dteId).toBeNull();
    const pago = await vendedor
      .post(`/contratos/${c.id}/pagos`)
      .send({
        claveIdempotencia: randomUUID(),
        monto: '266.59',
        recibido: '266.59',
      })
      .expect(201);
    const { id: pagoId, documentos } = pago.body as PagoRespuesta;
    expect(documentos).toEqual([]);

    const faltan = (await admin.get('/ventas/sin-documento').expect(200))
      .body as SinDocumento;
    expect(faltan.contratos).toContainEqual(
      expect.objectContaining({ contratoId: c.id, sucursalId: sucursales[0] }),
    );
    expect(faltan.intereses).toContainEqual(
      expect.objectContaining({
        pagoId,
        sucursalId: sucursales[0],
        cuota: 1,
        monto: '77.09',
      }),
    );
    await vendedor
      .post(`/contratos/${c.id}/factura`)
      .send({ puntoVentaId: cajas[0] })
      .expect(403);
    // La caja es de la sucursal del contrato.
    await admin
      .post(`/contratos/${c.id}/factura`)
      .send({ puntoVentaId: cajas[2] })
      .expect(404);

    await config({ momentoIvaInteres: 'AL_COBRAR', tasasIncluyenIva: false });
    await admin
      .post(`/contratos/${c.id}/factura`)
      .send({ puntoVentaId: cajas[0] })
      .expect(200);
    const emitido = await admin
      .post(`/pagos/${pagoId}/documentos`)
      .send({ puntoVentaId: cajas[0] })
      .expect(200);
    expect((emitido.body as PagoRespuesta).documentos).toHaveLength(1);
    const despues = (await admin.get('/ventas/sin-documento').expect(200))
      .body as SinDocumento;
    expect(despues.contratos.map((x) => x.contratoId)).not.toContain(c.id);
    expect(despues.intereses.map((x) => x.pagoId)).not.toContain(pagoId);
  });

  it('a una moto vendida sin color se le agrega, y nada más', async () => {
    const c = await contrato();
    const ruta = `/motos/${c.moto.id}`;
    await admin.patch(ruta).send({ color: 'Azul' }).expect(409);
    await prisma.moto.update({
      where: { id: c.moto.id },
      data: { color: null },
    });
    await admin.patch(ruta).send({ color: 'Azul', anio: 2020 }).expect(409);
    await admin.patch(ruta).send({ color: 'Azul' }).expect(200);
    await admin.patch(ruta).send({ color: 'Verde' }).expect(409);
  });

  it('el interés y la mora llevan su documento; el capital, no', async () => {
    const c = await contrato();
    await vencer(c.id);
    await config({ tratamientoMora: null });
    const sinDecidir = await cobrar(c.id, '100.00');
    expect(sinDecidir.status).toBe(422);
    expect(sinDecidir.text).toContain('cómo se trata la mora');
    expect(await prisma.pago.count({ where: { contratoId: c.id } })).toBe(0);
    await config({ tratamientoMora: 'INTERES_GRAVADO' });

    // Mora: 5 % de 189.50 más IVA = 10.71. Interés: 77.09.
    const clave = randomUUID();
    const pago = await cobrado(c.id, '100.00', { claveIdempotencia: clave });
    expect(pago.documentos.map((d) => [d.concepto, d.monto])).toEqual([
      ['MORA', '10.71'],
      ['INTERES', '77.09'],
    ]);
    const repetido = await cobrado(c.id, '100.00', {
      claveIdempotencia: clave,
    });
    expect(repetido.documentos).toEqual(pago.documentos);

    for (const { dteId } of pago.documentos) await procesar(dteId);
    const [mora, interes] = await Promise.all(
      pago.documentos.map((d) => ver(d.dteId)),
    );
    expect(mora.estado, mora.ultimoError ?? '').toBe('SELLADO');
    expect(doc(mora.codigoGeneracion)).toMatchObject({
      resumen: { totalPagar: 10.71, totalIva: 1.23 },
    });
    const enviado = doc(interes.codigoGeneracion);
    expect(enviado).toMatchObject({
      cuerpoDocumento: [{ tipoItem: 2, ventaGravada: 77.09 }],
      resumen: { totalPagar: 77.09, totalIva: 8.87, condicionOperacion: 1 },
    });
    expect(JSON.stringify(enviado)).toContain('Interés de la cuota 1 de 12');
    // Guarda las dos fechas.
    const [fila] = await prisma.cuotaInteres.findMany({
      where: { pagoId: pago.id, concepto: 'INTERES' },
    });
    expect(fila.fechaVencimiento).toEqual(sumarMeses(hoy(), -2));
    expect(fila.fechaCobro).toEqual(hoy());

    // Lo que falta de la cuota 1 es solo capital.
    expect((await cobrado(c.id, '50.00')).documentos).toEqual([]);
  });

  it('la mora como multa contractual no lleva documento', async () => {
    const c = await contrato();
    await vencer(c.id);
    await config({ tratamientoMora: 'MULTA_CONTRACTUAL' });
    const pago = await cobrado(c.id, '100.00');
    await config({ tratamientoMora: 'INTERES_GRAVADO' });
    expect(pago.documentos.map((d) => d.concepto)).toEqual(['INTERES']);
  });

  it('no factura con una configuración que contradice al contrato', async () => {
    const c = await contrato();
    await config({ tasasIncluyenIva: true });
    await cobrar(c.id, '100.00').expect(422);
    await config({ tasasIncluyenIva: false, momentoIvaInteres: 'AL_VENCER' });
    await cobrar(c.id, '100.00').expect(422);
    await config({ momentoIvaInteres: 'AL_COBRAR' });
    expect((await cobrado(c.id, '100.00')).documentos).toHaveLength(1);
  });

  it('con crédito fiscal, los intereses también lo llevan', async () => {
    const clienteId = await contribuyente();
    await prisma.cliente.update({
      where: { id: clienteId },
      data: { dui: nuevoDui() },
    });
    const { id } = await cotizar('560.00', clienteId);
    const r = await firmar(id, {
      puntoVentaId: cajas[0],
      tipoDocumento: '03',
    });
    expect(r.status, r.text).toBe(201);
    const c = r.body as ContratoRespuesta;
    const venta = await procesar(c.dteId);
    expect(venta.estado, venta.ultimoError ?? '').toBe('SELLADO');
    expect(doc(venta.codigoGeneracion)).toMatchObject({
      resumen: { condicionOperacion: 3, totalPagar: 2834 },
    });
    const { documentos } = await cobrado(c.id, '266.59');
    const interes = await procesar(documentos[0].dteId);
    expect(interes.estado, interes.ultimoError ?? '').toBe('SELLADO');
    expect(doc(interes.codigoGeneracion)).toMatchObject({
      identificacion: { tipoDte: '03' },
      cuerpoDocumento: [{ tipoItem: 2, tributos: ['20'] }],
      resumen: { totalGravada: 68.22, totalPagar: 77.09 },
    });
    // Se remite la moto, no los gastos ni el interés.
    const remitir = (dteId: number) =>
      admin.post('/dte/remisiones').send({
        claveIdempotencia: randomUUID(),
        puntoVentaId: cajas[0],
        titulo: '02',
        dteId,
      });
    await remitir(interes.id).expect(422);
    const remision = await remitir(venta.id).expect(201);
    const enviada = await procesar((remision.body as DteDetalle).id);
    expect(doc(enviada.codigoGeneracion).cuerpoDocumento).toHaveLength(1);
  });

  it('cobrar varias cuotas emite un documento por cada una', async () => {
    const c = await contrato();
    const { documentos } = await cobrado(c.id, c.totalPendiente);
    expect(documentos.map((d) => d.cuota)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
    const emitidos = await prisma.dte.findMany({
      where: { id: { in: documentos.map((d) => d.dteId) } },
    });
    expect(new Set(emitidos.map((d) => d.numeroControl)).size).toBe(12);
  });

  it('un pago se anula después de invalidar sus documentos', async () => {
    const c = await contrato();
    const pago = await cobrado(c.id, '266.59');
    const [{ dteId }] = pago.documentos;
    const anular = () =>
      admin.post(`/pagos/${pago.id}/anular`).send({ motivo: 'Error' });
    await anular().expect(409);
    await procesar(dteId);
    const r = await anular();
    expect(r.status).toBe(409);
    expect(r.text).toContain('Invalida primero');
    await invalidado(dteId);

    // Mientras el pago siga vigente, se puede facturar otra vez.
    const otra = await admin
      .post(`/pagos/${pago.id}/documentos`)
      .send({ puntoVentaId: cajas[0] })
      .expect(200);
    const [nuevo] = (otra.body as PagoRespuesta).documentos;
    expect(nuevo.dteId).not.toBe(dteId);
    await procesar(nuevo.dteId);
    await invalidado(nuevo.dteId);
    await anular().expect(200);
    await admin
      .post(`/pagos/${pago.id}/documentos`)
      .send({ puntoVentaId: cajas[0] })
      .expect(409);
  });

  it('un interés rechazado se corrige, o se anula con su pago', async () => {
    const c = await contrato();
    await procesar(c.dteId);
    simulador.fallar('rechazo');
    const pago = await cobrado(c.id, '266.59');
    const [{ dteId }] = pago.documentos;
    const antes = await procesar(dteId);
    expect(antes.estado).toBe('RECHAZADO');
    await admin.post(`/dte/${dteId}/reintentar`).expect(201);
    const corregido = await procesar(dteId);
    expect(corregido).toMatchObject({
      estado: 'SELLADO',
      numeroControl: antes.numeroControl,
    });

    simulador.fallar('rechazo');
    const segundo = await cobrado(c.id, '266.59');
    const otro = segundo.documentos[0].dteId;
    expect((await procesar(otro)).estado).toBe('RECHAZADO');
    await admin
      .post(`/pagos/${segundo.id}/anular`)
      .send({ motivo: 'Error' })
      .expect(200);
    await admin.post(`/dte/${otro}/reintentar`).expect(409);
  });

  it('un interés con error se reemplaza', async () => {
    const c = await contrato();
    const { documentos } = await cobrado(c.id, '266.59');
    const original = await procesar(documentos[0].dteId);
    const r = await reemplazar(original.id);
    expect(r.status, r.text).toBe(201);
    const nuevo = await procesar((r.body as DteDetalle).id);
    expect(nuevo.estado, nuevo.ultimoError ?? '').toBe('SELLADO');
    const e = await invalidar(original.id, { tipo: 1 }).expect(201);
    expect((await procesarEvento((e.body as EventoDetalle).id)).estado).toBe(
      'SELLADO',
    );
  });

  it('un contrato se anula después de invalidar su Factura', async () => {
    const c = await contrato();
    const anular = () =>
      admin.post(`/contratos/${c.id}/anular`).send({ motivo: 'Desistió' });
    await anular().expect(409);
    await procesar(c.dteId);
    await anular().expect(409);
    await invalidado(c.dteId!);
    await anular().expect(200);
    expect(
      await prisma.venta.findUnique({ where: { contratoId: c.id } }),
    ).toMatchObject({ estado: 'ANULADA' });
    await admin
      .post(`/contratos/${c.id}/factura`)
      .send({ puntoVentaId: cajas[0] })
      .expect(409);
  });

  it('con el plazo vencido se anula y queda constancia', async () => {
    const c = await contrato();
    await procesar(c.dteId);
    const { id, nombre } = await prisma.usuario.findUniqueOrThrow({
      where: { usuario: `admin-${corrida}` },
    });
    // Un documento sellado no se edita: se adelanta el reloj. Va directo al
    // servicio para no vencer las sesiones de las demás pruebas.
    vi.useFakeTimers({ toFake: ['Date'], now: sumarMeses(hoy(), 4) });
    try {
      await app.get(ContratosService).anular(
        {
          id,
          usuario: nombre,
          nombre,
          rol: nombre,
          empresaId,
          sucursalId: null,
          todasLasSucursales: true,
          permisos: [...PERMISOS],
        },
        c.id,
        'Desistió',
      );
    } finally {
      vi.useRealTimers();
    }
    const registro = await prisma.auditoria.findFirst({
      where: { accion: 'contratos.anular', entidadId: c.id },
    });
    expect(registro?.detalle).toMatchObject({ dteVigentes: [c.dteId] });
  });

  it('dos peticiones a la vez no facturan dos veces', async () => {
    const c = await contrato({});
    const pago = await cobrado(c.id, '266.59', { puntoVentaId: undefined });
    const pedir = (ruta: string) =>
      admin.post(ruta).send({ puntoVentaId: cajas[0] });
    for (const ruta of [
      `/contratos/${c.id}/factura`,
      `/pagos/${pago.id}/documentos`,
    ]) {
      const r = await Promise.all([pedir(ruta), pedir(ruta)]);
      expect(r.map((x) => x.status)).toEqual([200, 200]);
    }
    expect(
      await prisma.dte.count({
        where: {
          OR: [
            { venta: { contratoId: c.id } },
            { cuotaInteres: { pagoId: pago.id } },
          ],
        },
      }),
    ).toBe(2);
  });
});

describe('seguridad', () => {
  it('el simulador no se usa en producción ni en otra máquina', async () => {
    const cliente = new HaciendaCliente();
    const consultar = () => cliente.consultar('0', '01', 'X');
    process.env.DTE_SIMULADOR_URL = 'https://example.com';
    await expect(consultar()).rejects.toThrow('solo se usa en pruebas');
    process.env.DTE_SIMULADOR_URL = simulador.url;
    process.env.DTE_AMBIENTE = '01';
    await expect(consultar()).rejects.toThrow('hacen falta');
    process.env.DTE_PERMITIR_PRODUCCION = 'SI';
    await expect(consultar()).rejects.toThrow('solo se usa en pruebas');
    process.env.DTE_AMBIENTE = '00';
    process.env.DTE_PERMITIR_PRODUCCION = '';
  });

  it('las claves no quedan en la base ni en los registros', async () => {
    const { dteId } = await vender();
    expect((await procesar(dteId)).estado).toBe('SELLADO');
    const filas = await prisma.$queryRaw<{ texto: string }[]>`
      SELECT d::text AS texto FROM dte d WHERE empresa_id = ${empresaId}
      UNION ALL SELECT t::text FROM dte_transmisiones t
        JOIN dte ON dte.id = t.dte_id WHERE dte.empresa_id = ${empresaId}
      UNION ALL SELECT a::text FROM auditoria a WHERE empresa_id = ${empresaId}`;
    expect(filas.length).toBeGreaterThan(20);
    const todo = filas.map((f) => f.texto).join() + salida.join('');
    for (const secreto of Object.values(SECRETOS)) {
      expect(todo.includes(secreto)).toBe(false);
    }
    expect(todo).not.toContain('Bearer ');
  });

  it('no se ven documentos de otra empresa', async () => {
    const otra = await prisma.dte.findFirst({
      where: { empresaId: { not: empresaId } },
    });
    if (otra) await admin.get(`/dte/${otra.id}`).expect(404);
    expect(await codigoDe((await vender()).dteId)).toMatch(/^[0-9A-F-]{36}$/);
  });
});
