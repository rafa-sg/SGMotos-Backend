import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  fechaATexto,
  hoy,
  inicioDelDia,
  sumarDias,
  sumarMeses,
} from '../src/common/fechas.js';
import {
  PERMISOS,
  PERMISOS_VENDEDOR,
  type CodigoPermiso,
} from '../src/common/permisos.js';
import { configurarApp } from '../src/configurar-app.js';
import { cifrarClave } from '../src/modules/auth/clave.js';
import type {
  ContratoRespuesta,
  CuotaRespuesta,
} from '../src/modules/contratos/contratos.dto.js';
import type { OpcionCuota } from '../src/modules/cotizaciones/cotizaciones.dto.js';
import type {
  ReporteCobros,
  ReporteVencidas,
  ReporteVentas,
} from '../src/modules/reportes/reportes.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const CLAVE = 'clave-solo-de-prueba';

let app: INestApplication<App>;
let prisma: PrismaService;
let empresaId: number;
let modeloId: number;
let sucursales: number[];
// La base de pruebas conserva datos: cada ejecución usa nombres propios.
const corrida = randomUUID().slice(0, 8);
let serie = randomInt(90_000_000);
type Agente = ReturnType<typeof request.agent>;
let admin: Agente, vendedor1: Agente, vendedor2: Agente, soloLectura: Agente;

async function entrar(usuario: string) {
  const agente = request.agent(app.getHttpServer());
  await agente
    .post('/auth/login')
    .send({ usuario: `${usuario}-${corrida}`, clave: CLAVE })
    .expect(200);
  return agente;
}

async function crearMoto(sucursalId = sucursales[0], precio = '1000.00') {
  serie++;
  const moto = await prisma.moto.create({
    data: {
      empresaId,
      sucursalId,
      modeloId,
      precio,
      anio: 2027,
      chasis: `CH${corrida}${serie}`,
      motor: `MO${corrida}${serie}`,
    },
  });
  return moto.id;
}

const siguienteDui = () => `${String(++serie).padStart(8, '0')}-0`;

async function cotizar(
  opciones: { motoId?: number; plazoMeses?: number; dui?: string } = {},
) {
  const r = await vendedor1
    .post('/cotizaciones')
    .send({
      motoId: opciones.motoId ?? (await crearMoto()),
      prima: '100.00',
      plazoMeses: opciones.plazoMeses ?? 4,
      cliente: { nombre: 'Persona Inventada', dui: opciones.dui },
    })
    .expect(201);
  return r.body as { id: number; cliente: { id: number } };
}

async function firmar(plazoMeses = 4) {
  const { id } = await cotizar({ plazoMeses, dui: siguienteDui() });
  const r = await vendedor1
    .post(`/cotizaciones/${id}/firmar`)
    .send({})
    .expect(201);
  return r.body as ContratoRespuesta;
}

const cobrar = (
  agente: Agente,
  contratoId: number,
  monto: string,
  extra: object = {},
) =>
  agente.post(`/contratos/${contratoId}/pagos`).send({
    claveIdempotencia: randomUUID(),
    monto,
    recibido: monto,
    ...extra,
  });

const configurar = (cambio: object) =>
  admin.patch('/configuracion').send(cambio).expect(200);

const ver = async (id: number) =>
  (await vendedor1.get(`/contratos/${id}`).expect(200))
    .body as ContratoRespuesta;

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
  const empresa = await prisma.empresa.create({
    data: {
      nombre: `Empresa ${corrida}`,
      configuracion: { create: {} },
      modelos: { create: { marca: 'Marca', nombre: 'Modelo' } },
    },
    include: { modelos: true },
  });
  empresaId = empresa.id;
  modeloId = empresa.modelos[0].id;
  const rol = (
    nombre: string,
    todasLasSucursales: boolean,
    permisos: readonly CodigoPermiso[],
  ) =>
    prisma.rol.create({
      data: {
        nombre: `${nombre} ${corrida}`,
        todasLasSucursales,
        permisos: { create: permisos.map((p) => ({ permisoCodigo: p })) },
      },
    });
  const rolAdmin = await rol('Administrador', true, PERMISOS);
  const rolVendedor = await rol('Vendedor', false, PERMISOS_VENDEDOR);
  const rolLectura = await rol('Lectura', false, ['contratos.ver']);

  sucursales = [];
  for (const nombre of ['Uno', 'Dos']) {
    sucursales.push(
      (
        await prisma.sucursal.create({
          data: { empresaId, nombre: `${nombre} ${corrida}` },
        })
      ).id,
    );
  }
  const claveHash = await cifrarClave(CLAVE);
  await prisma.usuario.createMany({
    data: [
      { usuario: 'admin', rolId: rolAdmin.id, sucursalId: null },
      {
        usuario: 'vendedor1',
        rolId: rolVendedor.id,
        sucursalId: sucursales[0],
      },
      {
        usuario: 'vendedor2',
        rolId: rolVendedor.id,
        sucursalId: sucursales[1],
      },
      { usuario: 'lectura', rolId: rolLectura.id, sucursalId: sucursales[0] },
    ].map((u) => ({
      ...u,
      empresaId,
      usuario: `${u.usuario}-${corrida}`,
      nombre: u.usuario,
      claveHash,
    })),
  });
  const comun = {
    primaMinimaPorcentaje: '10',
    moraPorcentaje: '5',
    gastosAdministrativos: '35',
  } as const;
  await prisma.plan.createMany({
    data: [
      {
        empresaId,
        nombre: 'Tres',
        plazoMinimo: 3,
        plazoMaximo: 3,
        tasa: '0',
        ...comun,
      },
      {
        empresaId,
        nombre: 'Crédito',
        plazoMinimo: 4,
        plazoMaximo: 24,
        tasa: '3',
        ...comun,
      },
    ],
  });

  admin = await entrar('admin');
  vendedor1 = await entrar('vendedor1');
  vendedor2 = await entrar('vendedor2');
  soloLectura = await entrar('lectura');
});

afterAll(() => app?.close());

describe('sesión', () => {
  it('rechaza sin sesión y con clave incorrecta', async () => {
    const http = request(app.getHttpServer());
    await http.get('/contratos').expect(401);
    await http
      .post('/auth/login')
      .send({ usuario: `admin-${corrida}`, clave: 'otra' })
      .expect(401);
    await http
      .post('/auth/login')
      .send({ usuario: 'nadie', clave: 'otra' })
      .expect(401);
  });

  it('usa cookie httpOnly y deja de servir al cerrar sesión', async () => {
    const r = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ usuario: `admin-${corrida}`, clave: CLAVE });
    const cookie = r.headers['set-cookie'][0];
    expect(cookie).toContain('HttpOnly');
    expect(JSON.stringify(r.body)).not.toContain('clave');

    const conCookie = request(app.getHttpServer());
    await conCookie.get('/auth/yo').set('Cookie', cookie).expect(200);
    await conCookie.post('/auth/logout').set('Cookie', cookie).expect(204);
    await conCookie.get('/auth/yo').set('Cookie', cookie).expect(401);
  });
});

describe('cotizar', () => {
  it('devuelve juntas las cuotas de 3 a 24 meses, la de 3 sin intereses', async () => {
    const r = await vendedor1
      .post('/cotizaciones/calcular')
      .send({ motoId: await crearMoto(), prima: '100.00' })
      .expect(200);
    const opciones = (r.body as { opciones: OpcionCuota[] }).opciones;
    expect(opciones.map((o) => o.plazoMeses)).toEqual(
      Array.from({ length: 22 }, (_, i) => i + 3),
    );
    expect(opciones[0]).toMatchObject({
      gastosAdministrativos: '35.00',
      primaNeta: '65.00',
      montoFinanciado: '935.00',
      cuota: '311.67',
      totalIntereses: '0.00',
      cumplePrimaMinima: true,
    });
    expect(opciones[1]).toMatchObject({
      cuota: '265.45',
      totalIntereses: '126.80',
    });

    const sinGastos = await vendedor1
      .post('/cotizaciones/calcular')
      .send({ motoId: await crearMoto(), prima: '100.00', sinGastos: true })
      .expect(200);
    expect(
      (sinGastos.body as { opciones: OpcionCuota[] }).opciones[0],
    ).toMatchObject({ montoFinanciado: '900.00', cuota: '300.00' });
  });

  it('calcula con la tasa y los gastos negociados', async () => {
    const motoId = await crearMoto();
    const calcular = async (cambio: object) => {
      const r = await vendedor1
        .post('/cotizaciones/calcular')
        .send({ motoId, prima: '100.00', ...cambio })
        .expect(200);
      return (r.body as { opciones: OpcionCuota[] }).opciones;
    };
    const negociado = { tasa: '2.5', gastosAdministrativos: '50.00' };
    const [tres, cuatro] = await calcular(negociado);
    // La promoción de tasa 0 no cambia de tasa.
    expect(tres).toMatchObject({ tasa: '0', montoFinanciado: '950.00' });
    // 950 / 4 + 950 x 2.5 % x 1.13.
    expect(cuatro).toMatchObject({
      tasa: '2.5',
      gastosAdministrativos: '50.00',
      cuota: '264.34',
    });
    const [sinGastos] = await calcular({ ...negociado, sinGastos: true });
    expect(sinGastos.montoFinanciado).toBe('900.00');
  });

  it('rechaza prima baja, dinero como número y plazo sin plan', async () => {
    const base = {
      motoId: await crearMoto(),
      prima: '100.00',
      plazoMeses: 4,
      cliente: { nombre: 'Persona Inventada' },
    };
    const enviar = (cambio: object) =>
      vendedor1.post('/cotizaciones').send({ ...base, ...cambio });
    await enviar({ prima: '99.99' }).expect(422);
    await enviar({ prima: '1000.00' }).expect(422);
    await enviar({ prima: 100 }).expect(400);
    await enviar({ plazoMeses: 25 }).expect(422);
    await enviar({ clienteId: 1 }).expect(400);
    await enviar({ precio: '1.00' }).expect(400);
    await enviar({ tasa: 2.5 }).expect(400);
    await enviar({ tasa: '-1' }).expect(400);
    await enviar({ gastosAdministrativos: '-1.00' }).expect(400);
    await enviar({
      tasa: '99.99',
      plazoMeses: 24,
      gastosAdministrativos: '999999999',
    }).expect(422);
  });

  it('no repite un DUI ni deja un cliente a medias', async () => {
    const dui = siguienteDui();
    await cotizar({ dui });
    const antes = await prisma.cliente.count();
    await vendedor1
      .post('/cotizaciones')
      .send({
        motoId: await crearMoto(),
        prima: '100.00',
        plazoMeses: 4,
        cliente: { nombre: 'Otra Persona', dui },
      })
      .expect(409);
    expect(await prisma.cliente.count()).toBe(antes);
  });

  it('solo elimina cotizaciones sin contrato y con permiso', async () => {
    const { id } = await cotizar();
    await vendedor1.delete(`/cotizaciones/${id}`).expect(403);
    await admin.delete(`/cotizaciones/${id}`).expect(204);
    await admin.get(`/cotizaciones/${id}`).expect(404);

    const contrato = await firmar();
    const { cotizacionId } = await prisma.contrato.findUniqueOrThrow({
      where: { id: contrato.id },
    });
    await admin.delete(`/cotizaciones/${cotizacionId}`).expect(409);
  });
});

describe('firmar', () => {
  it('pide DUI, copia las condiciones y genera las cuotas', async () => {
    const c = await cotizar({ plazoMeses: 6 });
    await vendedor1.post(`/cotizaciones/${c.id}/firmar`).send({}).expect(422);
    await vendedor1
      .patch(`/clientes/${c.cliente.id}`)
      .send({ nombre: null })
      .expect(400);
    await vendedor1
      .patch(`/clientes/${c.cliente.id}`)
      .send({ dui: siguienteDui() })
      .expect(200);
    const r = await vendedor1
      .post(`/cotizaciones/${c.id}/firmar`)
      .send({})
      .expect(201);
    const contrato = r.body as ContratoRespuesta;
    expect(contrato).toMatchObject({
      estado: 'FIRMADO',
      tasa: '3',
      moraPorcentaje: '5',
      gastosAdministrativos: '35.00',
      capitalRestante: '935.00',
      exigibleHoy: '0.00',
      moto: { estado: 'VENDIDA' },
    });
    expect(contrato.cuotas).toHaveLength(6);
    expect(contrato.cuotas[0].fechaVencimiento).toBe(
      fechaATexto(sumarMeses(hoy(), 1)),
    );
  });

  it('dos firmas simultáneas de la misma moto dejan un solo contrato', async () => {
    const motoId = await crearMoto();
    const a = await cotizar({ motoId, dui: siguienteDui() });
    const b = await cotizar({ motoId, dui: siguienteDui() });
    const respuestas = await Promise.all(
      [a, b].map((c) =>
        vendedor1.post(`/cotizaciones/${c.id}/firmar`).send({}),
      ),
    );
    expect(respuestas.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.contrato.count({ where: { motoId } })).toBe(1);
  });

  it('guarda el color al firmar solo si la moto no tiene', async () => {
    for (const [antes, despues] of [
      [null, 'Rojo'],
      ['Negro', 'Negro'],
    ]) {
      const motoId = await crearMoto();
      await prisma.moto.update({
        where: { id: motoId },
        data: { color: antes },
      });
      const { id } = await cotizar({ motoId, dui: siguienteDui() });
      const ruta = `/cotizaciones/${id}/firmar`;
      await vendedor1.post(ruta).send({ color: '  ' }).expect(400);
      const r = await vendedor1.post(ruta).send({ color: ' Rojo ' });
      expect(r.status).toBe(201);
      expect((r.body as ContratoRespuesta).moto.color).toBe(despues);
    }
  });

  it('firma lo negociado y sigue comparando el resto con el plan', async () => {
    const plan = await prisma.plan.findFirstOrThrow({
      where: { empresaId, plazoMinimo: 4 },
    });
    const preparar = async (agente: Agente, cambio: object) => {
      const r = await agente
        .post('/cotizaciones')
        .send({
          motoId: await crearMoto(),
          prima: '100.00',
          plazoMeses: 4,
          cliente: { nombre: 'Persona Inventada', dui: siguienteDui() },
          ...cambio,
        })
        .expect(201);
      const { id } = r.body as { id: number };
      return () => agente.post(`/cotizaciones/${id}/firmar`).send({});
    };
    const negociado = { tasa: '2.5', gastosAdministrativos: '50.00' };
    for (const agente of [vendedor1, admin]) {
      const r = await (await preparar(agente, negociado))().expect(201);
      expect(r.body).toMatchObject({
        tasa: '2.5',
        gastosAdministrativos: '50.00',
        montoFinanciado: '950.00',
        cuota: '264.34',
      });
    }

    const todo = await preparar(vendedor1, negociado);
    const soloTasa = await preparar(vendedor1, { tasa: '2.5' });
    const soloGastos = await preparar(vendedor1, {
      gastosAdministrativos: '50.00',
    });
    const cambiar = (data: object) =>
      prisma.plan.update({ where: { id: plan.id }, data });
    try {
      await cambiar({ tasa: '3.5' });
      await soloGastos().expect(409);
      await cambiar({ tasa: plan.tasa, gastosAdministrativos: '40' });
      await soloTasa().expect(409);
      await todo().expect(201);
    } finally {
      await cambiar({
        tasa: plan.tasa,
        gastosAdministrativos: plan.gastosAdministrativos,
      });
    }
  });

  it('no firma si el precio cambió después de cotizar', async () => {
    const motoId = await crearMoto();
    const { id } = await cotizar({ motoId, dui: siguienteDui() });
    await prisma.moto.update({
      where: { id: motoId },
      data: { precio: '1100' },
    });
    await vendedor1.post(`/cotizaciones/${id}/firmar`).send({}).expect(409);
  });
});

describe('cobrar', () => {
  it('reintentar el mismo cobro no cobra dos veces, ni a la vez', async () => {
    const { id } = await firmar();
    const clave = { claveIdempotencia: randomUUID() };
    const r = await Promise.all(
      [1, 2, 3].map(() => cobrar(vendedor1, id, '50.00', clave)),
    );
    expect(r.map((x) => x.status)).toEqual([201, 201, 201]);
    expect(new Set(r.map((x) => (x.body as { id: number }).id)).size).toBe(1);
    expect(await prisma.pago.count({ where: { contratoId: id } })).toBe(1);
    await cobrar(vendedor1, id, '60.00', clave).expect(409);
  });

  it('cobros distintos a la vez no superan la deuda', async () => {
    const { id, totalPendiente } = await firmar();
    const r = await Promise.all(
      [1, 2, 3].map(() => cobrar(vendedor1, id, totalPendiente)),
    );
    expect(r.filter((x) => x.status === 201)).toHaveLength(1);
    expect(await ver(id)).toMatchObject({
      estado: 'FINALIZADO',
      capitalRestante: '0.00',
      totalPendiente: '0.00',
    });
  });

  it('cobra mora una vez por cuota vencida y calcula el cambio', async () => {
    const { id, cuotas } = await firmar();
    await prisma.cuota.update({
      where: { id: cuotas[0].id },
      data: { fechaVencimiento: sumarMeses(hoy(), -2) },
    });
    const antes = await ver(id);
    // 5 % de los 233.75 de capital de la cuota.
    expect(antes.moraPendiente).toBe('13.21');
    expect(antes.cuotas[0].enMora).toBe(true);
    expect(antes.exigibleHoy).toBe(antes.cuotas[0].totalPendiente);

    const r = await cobrar(vendedor1, id, '20.00', {
      recibido: '30.00',
    }).expect(201);
    expect(r.body).toMatchObject({
      mora: '13.21',
      interes: '6.79',
      capital: '0.00',
      cambio: '10.00',
    });
    expect((await ver(id)).moraPendiente).toBe('0.00');
  });

  it('reproduce las pantallas del sistema anterior', async () => {
    // 1000 - 335 + 35 de gastos = 700 financiados a 18 meses, sin IVA.
    await configurar({ ivaPorcentaje: '0' });
    const cotizacion = await vendedor1
      .post('/cotizaciones')
      .send({
        motoId: await crearMoto(),
        prima: '335.00',
        plazoMeses: 18,
        cliente: { nombre: 'Persona Inventada', dui: siguienteDui() },
      })
      .expect(201);
    const firmado = await vendedor1
      .post(`/cotizaciones/${(cotizacion.body as { id: number }).id}/firmar`)
      .send({})
      .expect(201);
    // El contrato conserva sus condiciones aunque cambie la configuración.
    await configurar({ ivaPorcentaje: '13' });
    const { id, cuotas } = firmado.body as ContratoRespuesta;
    expect(cuotas[0].monto).toBe('59.89');

    // 14 cuotas pagadas y un abono de 34.34 (21.00 + 13.34) a la número 15.
    await cobrar(vendedor1, id, '872.80').expect(201);
    for (const c of cuotas) {
      await prisma.cuota.update({
        where: { id: c.id },
        data: { fechaVencimiento: sumarMeses(hoy(), c.numero - 60) },
      });
    }
    expect(await ver(id)).toMatchObject({
      capitalVencido: '142.20',
      interesVencido: '63.00',
      capitalRestante: '142.20',
    });

    const desglose = {
      mora: '1.28',
      interes: '0.00',
      capital: '25.55',
      capitalRestante: '116.65',
    };
    const previo = await vendedor1
      .post(`/contratos/${id}/pagos/calcular`)
      .send({ monto: '26.83' })
      .expect(200);
    expect(previo.body).toMatchObject(desglose);
    expect(await prisma.pago.count({ where: { contratoId: id } })).toBe(1);
    const cobro = await cobrar(vendedor1, id, '26.83').expect(201);
    expect(cobro.body).toMatchObject(desglose);
  });

  it('rechaza cobrar de más, cero o con efectivo insuficiente', async () => {
    const { id } = await firmar();
    await cobrar(vendedor1, id, '99999.00').expect(422);
    await cobrar(vendedor1, id, '0.00').expect(422);
    await cobrar(vendedor1, id, '50.00', { recibido: '49.99' }).expect(422);
    expect(await prisma.pago.count({ where: { contratoId: id } })).toBe(0);
  });

  it('pagar cuota por cuota cuadra al centavo y queda en auditoría', async () => {
    const contrato = await firmar(7);
    let capital = 0;
    for (const c of contrato.cuotas as CuotaRespuesta[]) {
      const r = await cobrar(vendedor1, contrato.id, c.monto).expect(201);
      const pago = r.body as { capital: string; interes: string };
      expect(pago).toMatchObject({ capital: c.capital, interes: c.interes });
      capital += Math.round(Number(pago.capital) * 100);
    }
    expect(capital).toBe(93500);
    expect((await ver(contrato.id)).estado).toBe('FINALIZADO');
    await cobrar(vendedor1, contrato.id, '1.00').expect(409);

    const pagos = await prisma.pago.findMany({
      where: { contratoId: contrato.id },
    });
    const registros = await prisma.auditoria.count({
      where: {
        accion: 'pagos.registrar',
        entidadId: { in: pagos.map((p) => p.id) },
      },
    });
    expect(registros).toBe(7);
  });
});

describe('permisos y sucursales, llamando a la API directamente', () => {
  it('un vendedor no ve ni cobra en otra sucursal', async () => {
    const motoId = await crearMoto();
    const cotizacion = await cotizar({ motoId, dui: siguienteDui() });
    const { id } = await firmar();
    const pago = await cobrar(vendedor1, id, '10.00').expect(201);
    const pagoId = (pago.body as { id: number }).id;

    await vendedor2.get(`/contratos/${id}`).expect(404);
    await vendedor2.get(`/contratos/${id}/pagos`).expect(404);
    await vendedor2.get(`/pagos/${pagoId}`).expect(404);
    await cobrar(vendedor2, id, '10.00').expect(404);
    await vendedor2
      .post(`/contratos/${id}/pagos/calcular`)
      .send({ monto: '10.00' })
      .expect(404);
    await vendedor2.get(`/cotizaciones/${cotizacion.id}`).expect(404);
    await vendedor2
      .post(`/cotizaciones/${cotizacion.id}/firmar`)
      .send({})
      .expect(404);
    await vendedor2
      .patch(`/clientes/${cotizacion.cliente.id}`)
      .send({ nombre: 'Cambio' })
      .expect(404);
    await vendedor2
      .post('/cotizaciones/calcular')
      .send({ motoId, prima: '100.00' })
      .expect(404);
    for (const ruta of ['/contratos', '/clientes', '/cotizaciones', '/motos']) {
      const r = await vendedor2.get(ruta).expect(200);
      expect((r.body as { total: number }).total).toBe(0);
    }
    await admin.get(`/contratos/${id}`).expect(200);
  });

  it('sin permiso responde 403', async () => {
    const { id } = await firmar();
    await soloLectura.get(`/contratos/${id}`).expect(200);
    await cobrar(soloLectura, id, '10.00').expect(403);
    await soloLectura.get('/clientes').expect(403);
  });

  it('el vendedor cobra en su sucursal, pero no elimina, anula ni cambia planes', async () => {
    const cotizacion = await cotizar();
    await vendedor1.delete(`/cotizaciones/${cotizacion.id}`).expect(403);
    await admin.delete(`/cotizaciones/${cotizacion.id}`).expect(204);

    const { id, cuotas } = await firmar();
    const pago = await cobrar(vendedor1, id, cuotas[0].monto).expect(201);
    const pagoId = (pago.body as { id: number }).id;
    const motivo = 'Motivo de prueba';
    await vendedor1
      .post(`/pagos/${pagoId}/anular`)
      .send({ motivo })
      .expect(403);
    await vendedor1
      .post(`/contratos/${id}/anular`)
      .send({ motivo })
      .expect(403);
    await vendedor1.post('/planes').send({}).expect(403);
    await vendedor1.patch('/configuracion').send({}).expect(403);

    // El mismo vendedor, en otra sucursal, no encuentra el contrato.
    const cambiarSucursal = (sucursalId: number) =>
      prisma.usuario.update({
        where: { usuario: `vendedor1-${corrida}` },
        data: { sucursalId },
      });
    await cambiarSucursal(sucursales[1]);
    try {
      await vendedor1.get(`/contratos/${id}`).expect(404);
      await cobrar(vendedor1, id, '10.00').expect(404);
    } finally {
      await cambiarSucursal(sucursales[0]);
    }
  });

  it('la lista muestra el capital restante y busca por DUI', async () => {
    const contrato = await firmar();
    await cobrar(vendedor1, contrato.id, contrato.cuotas[0].monto).expect(201);
    const r = await vendedor1
      .get('/contratos')
      .query({ buscar: contrato.cliente.dui, estado: 'FIRMADO' })
      .expect(200);
    expect(r.body).toMatchObject({
      total: 1,
      datos: [
        {
          id: contrato.id,
          capitalRestante: (await ver(contrato.id)).capitalRestante,
        },
      ],
    });
  });
});

describe('clientes y motos', () => {
  const datosMoto = () => ({
    chasis: `ch ${corrida}${++serie}`,
    motor: `mo${corrida}${serie}`,
    marca: 'Marca',
    modelo: 'Modelo',
    anio: 2027,
    precio: '1500.00',
  });

  it('registra clientes en la sucursal correcta y sin DUI repetido', async () => {
    const dui = siguienteDui();
    const datos = { nombre: 'Persona Inventada', dui };
    const r = await vendedor1.post('/clientes').send(datos).expect(201);
    const cliente = r.body as { id: number; sucursalId: number };
    expect(cliente.sucursalId).toBe(sucursales[0]);
    await vendedor1.get(`/clientes/${cliente.id}`).expect(200);
    await vendedor2.get(`/clientes/${cliente.id}`).expect(404);
    await vendedor2.post('/clientes').send(datos).expect(409);

    const otro = { nombre: 'Otra Persona' };
    await vendedor1
      .post('/clientes')
      .send({ ...otro, sucursalId: sucursales[1] })
      .expect(403);
    await admin.post('/clientes').send(otro).expect(400);
    await admin
      .post('/clientes')
      .send({ ...otro, sucursalId: sucursales[1] })
      .expect(201);
  });

  it('no quita el DUI de un cliente con contrato', async () => {
    const { cliente } = await firmar();
    await vendedor1
      .patch(`/clientes/${cliente.id}`)
      .send({ dui: null })
      .expect(422);
  });

  it('el vendedor no registra motos, y no se repiten chasis ni motor', async () => {
    const datos = { ...datosMoto(), sucursalId: sucursales[0] };
    await vendedor1.post('/motos').send(datos).expect(403);
    const r = await admin.post('/motos').send(datos).expect(201);
    const moto = r.body as { id: number; chasis: string };
    expect(moto.chasis).toBe(datos.chasis.replace(' ', '').toUpperCase());
    await vendedor1.get(`/motos/${moto.id}`).expect(200);
    await vendedor2.get(`/motos/${moto.id}`).expect(404);

    const otra = { ...datosMoto(), sucursalId: sucursales[0] };
    await admin
      .post('/motos')
      .send({ ...otra, chasis: datos.chasis.toUpperCase() })
      .expect(409);
    await admin
      .post('/motos')
      .send({ ...otra, motor: datos.motor })
      .expect(409);
    await admin
      .post('/motos')
      .send({ ...otra, precio: '0' })
      .expect(422);
  });

  it('edita motos disponibles, no las vendidas', async () => {
    const id = await crearMoto();
    const r = await admin
      .patch(`/motos/${id}`)
      .send({ precio: '1100.00' })
      .expect(200);
    expect(r.body).toMatchObject({ precio: '1100.00', modelo: 'Modelo' });
    await vendedor1.patch(`/motos/${id}`).send({ precio: '1.00' }).expect(403);
    const { moto } = await firmar();
    await admin.patch(`/motos/${moto.id}`).send({ precio: '1.00' }).expect(409);
  });

  it('reutiliza el modelo aunque cambien las mayúsculas, también a la vez', async () => {
    const marca = 'Nueva_%';
    const registrar = (modelo: string) =>
      admin
        .post('/motos')
        .send({
          ...datosMoto(),
          marca: marca.toUpperCase(),
          modelo,
          sucursalId: sucursales[0],
        })
        .expect(201);
    const [a] = await Promise.all([registrar('Urbana'), registrar('URBANA')]);
    const contar = () =>
      prisma.modelo.count({
        where: { empresaId, nombre: { equals: 'urbana', mode: 'insensitive' } },
      });
    expect(await contar()).toBe(1);

    const { id } = a.body as { id: number };
    const r = await admin
      .patch(`/motos/${id}`)
      .send({ modelo: 'Otra' })
      .expect(200);
    expect(r.body).toMatchObject({ marca: 'NUEVA_%', modelo: 'Otra' });
    const lista = await vendedor1
      .get('/motos')
      .query({ buscar: 'nueva' })
      .expect(200);
    expect((lista.body as { total: number }).total).toBe(2);
  });

  it('el administrador no ve ni usa datos de otra empresa', async () => {
    const otra = await prisma.empresa.create({
      data: {
        nombre: `Otra ${corrida}`,
        sucursales: { create: { nombre: 'Ajena' } },
      },
      include: { sucursales: true },
    });
    const sucursalId = otra.sucursales[0].id;
    const ajeno = await prisma.cliente.create({
      data: { empresaId: otra.id, sucursalId, nombre: 'Persona Inventada' },
    });
    await admin.get(`/clientes/${ajeno.id}`).expect(404);
    await admin
      .post('/clientes')
      .send({ nombre: 'Persona Inventada', sucursalId })
      .expect(404);
    // La base tampoco acepta una sucursal que no es de la empresa.
    await expect(
      prisma.cliente.create({
        data: { empresaId, sucursalId, nombre: 'Persona Inventada' },
      }),
    ).rejects.toThrow();
  });

  it('cada quien ve sus sucursales', async () => {
    const r = await vendedor1.get('/sucursales').expect(200);
    expect((r.body as { id: number }[]).map((s) => s.id)).toEqual([
      sucursales[0],
    ]);
    const todas = await admin.get('/sucursales').expect(200);
    expect((todas.body as { id: number }[]).map((s) => s.id)).toEqual(
      sucursales,
    );
  });
});

describe('anular contratos', () => {
  const motivo = 'Motivo de prueba';

  it('solo el administrador, con motivo, y la moto vuelve a estar disponible', async () => {
    const { id, moto } = await firmar();
    await cobrar(vendedor1, id, '50.00').expect(201);
    await vendedor1
      .post(`/contratos/${id}/anular`)
      .send({ motivo })
      .expect(403);
    await admin.post(`/contratos/${id}/anular`).send({}).expect(400);
    await admin
      .post(`/contratos/${id}/anular`)
      .send({ motivo: '        ' })
      .expect(400);

    const r = await admin
      .post(`/contratos/${id}/anular`)
      .send({ motivo })
      .expect(200);
    expect(r.body).toMatchObject({
      estado: 'ANULADO',
      anulacion: { motivo, usuario: 'admin' },
      moto: { estado: 'DISPONIBLE' },
      exigibleHoy: '0.00',
      totalPendiente: '0.00',
    });
    await admin.post(`/contratos/${id}/anular`).send({ motivo }).expect(409);
    await cobrar(vendedor1, id, '10.00').expect(409);
    expect(await prisma.pago.count({ where: { contratoId: id } })).toBe(1);
    expect(
      await prisma.auditoria.count({
        where: { accion: 'contratos.anular', entidadId: id },
      }),
    ).toBe(1);

    // La misma moto se puede vender otra vez.
    const nueva = await cotizar({ motoId: moto.id, dui: siguienteDui() });
    await vendedor1
      .post(`/cotizaciones/${nueva.id}/firmar`)
      .send({})
      .expect(201);
  });

  it('un cobro y una anulación a la vez no se mezclan', async () => {
    const { id } = await firmar();
    const [cobro, anulacion] = await Promise.all([
      cobrar(vendedor1, id, '50.00'),
      admin.post(`/contratos/${id}/anular`).send({ motivo }),
    ]);
    expect(anulacion.status).toBe(200);
    expect([201, 409]).toContain(cobro.status);
    expect(await prisma.pago.count({ where: { contratoId: id } })).toBe(
      cobro.status === 201 ? 1 : 0,
    );
  });
});

describe('anular pagos', () => {
  const motivo = 'Motivo de prueba';
  const anular = (agente: Agente, pagoId: number) =>
    agente.post(`/pagos/${pagoId}/anular`).send({ motivo });
  const idDe = (r: { body: unknown }) => (r.body as { id: number }).id;

  it('solo el administrador, con motivo, y el saldo vuelve a ser el de antes', async () => {
    const { id, cuotas } = await firmar();
    await prisma.cuota.update({
      where: { id: cuotas[0].id },
      data: { fechaVencimiento: sumarMeses(hoy(), -2) },
    });
    await cobrar(vendedor1, id, '5.00').expect(201);
    const antes = await ver(id);

    // Cubre mora, interés y capital de la primera y parte de la segunda.
    const clave = { claveIdempotencia: randomUUID() };
    const cobro = await cobrar(vendedor1, id, '300.00', clave).expect(201);
    const pagoId = idDe(cobro);
    await anular(vendedor1, pagoId).expect(403);
    await admin.post(`/pagos/${pagoId}/anular`).send({}).expect(400);

    const r = await anular(admin, pagoId).expect(200);
    expect(r.body).toMatchObject({
      id: pagoId,
      monto: '300.00',
      anulacion: { motivo, usuario: 'admin' },
    });
    expect(await ver(id)).toEqual(antes);

    // El pago no se borra, y reintentar su cobro no lo revive.
    const historial = await vendedor1.get(`/contratos/${id}/pagos`).expect(200);
    expect(historial.body).toMatchObject([
      { id: pagoId, anulacion: { motivo } },
      { anulacion: null },
    ]);
    await cobrar(vendedor1, id, '300.00', clave).expect(409);
    await anular(admin, pagoId).expect(409);
    expect(await ver(id)).toEqual(antes);
    expect(
      await prisma.auditoria.count({
        where: { accion: 'pagos.anular', entidadId: pagoId },
      }),
    ).toBe(1);
  });

  it('se anulan del más reciente al más antiguo y el contrato se reactiva', async () => {
    const { id, cuotas, totalPendiente } = await firmar();
    const primero = idDe(
      await cobrar(vendedor1, id, cuotas[0].monto).expect(201),
    );
    const resto = (await ver(id)).totalPendiente;
    const segundo = idDe(await cobrar(vendedor1, id, resto).expect(201));
    expect((await ver(id)).estado).toBe('FINALIZADO');

    await anular(admin, primero).expect(409);
    await anular(admin, segundo).expect(200);
    expect(await ver(id)).toMatchObject({
      estado: 'FIRMADO',
      totalPendiente: resto,
    });
    await anular(admin, primero).expect(200);
    expect((await ver(id)).totalPendiente).toBe(totalPendiente);
    await cobrar(vendedor1, id, totalPendiente).expect(201);
    expect((await ver(id)).estado).toBe('FINALIZADO');
  });

  it('dos anulaciones a la vez corrigen el saldo una sola vez', async () => {
    const { id, totalPendiente } = await firmar();
    const pagoId = idDe(await cobrar(vendedor1, id, '50.00').expect(201));
    const r = await Promise.all([1, 2].map(() => anular(admin, pagoId)));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await ver(id)).totalPendiente).toBe(totalPendiente);
  });

  it('no anula pagos de un contrato anulado', async () => {
    const { id } = await firmar();
    const pagoId = idDe(await cobrar(vendedor1, id, '50.00').expect(201));
    await admin.post(`/contratos/${id}/anular`).send({ motivo }).expect(200);
    await anular(admin, pagoId).expect(409);
  });
});

describe('reportes', () => {
  const motivo = 'Motivo de prueba';
  // Cada prueba usa un año propio, lejos de los datos de las demás.
  const pedir = async <T>(
    agente: Agente,
    reporte: string,
    filtro: object,
    estado = 200,
  ) =>
    (await agente.get(`/reportes/${reporte}`).query(filtro).expect(estado))
      .body as T;

  const mover = (id: number, fecha: string) =>
    prisma.contrato.update({
      where: { id },
      data: { fechaFirma: new Date(fecha) },
    });

  it('ventas: separa capital e interés, sin anulados ni otras fechas', async () => {
    const rango = { desde: '2001-03-01', hasta: '2001-03-31' };
    const credito = await firmar(4);
    const sinIntereses = await firmar(3);
    const anulado = await firmar(4);
    const fuera = await firmar(4);
    await mover(credito.id, rango.desde);
    await mover(sinIntereses.id, rango.hasta);
    await mover(anulado.id, '2001-03-15');
    await mover(fuera.id, '2001-04-01');
    await admin
      .post(`/contratos/${anulado.id}/anular`)
      .send({ motivo })
      .expect(200);

    const r = await pedir<ReporteVentas>(vendedor1, 'ventas', rango);
    const total = {
      cantidad: 2,
      precio: '2000.00',
      prima: '200.00',
      gastos: '70.00',
      capital: '1870.00',
      interes: '126.80',
    };
    expect(r.total).toEqual(total);
    expect(r.porSucursal).toEqual([
      { ...total, sucursalId: sucursales[0], sucursal: `Uno ${corrida}` },
    ]);
    expect(r.detalle).toMatchObject([
      { contratoId: credito.id, interes: '126.80', vendedor: 'vendedor1' },
      { contratoId: sinIntereses.id, interes: '0.00', plazoMeses: 3 },
    ]);
  });

  it('cobros: usa el día de El Salvador, cuenta contratos anulados y omite pagos anulados', async () => {
    const dia = '2002-05-10';
    const inicio = inicioDelDia(new Date(dia)).getTime();
    const fin = inicioDelDia(new Date('2002-05-11')).getTime();
    const { id, cuotas } = await firmar();
    await prisma.cuota.update({
      where: { id: cuotas[0].id },
      data: { fechaVencimiento: sumarMeses(hoy(), -2) },
    });
    const pagar = async (monto: string, instante: number) => {
      const r = await cobrar(vendedor1, id, monto).expect(201);
      const pagoId = (r.body as { id: number }).id;
      await prisma.pago.update({
        where: { id: pagoId },
        data: { creadoEn: new Date(instante) },
      });
      return pagoId;
    };
    await pagar('1.00', inicio - 1);
    const primero = await pagar('50.00', inicio);
    const ultimo = await pagar('20.00', fin - 1);
    await pagar('2.00', fin);
    const anulado = await pagar('3.00', inicio);
    await admin.post(`/pagos/${anulado}/anular`).send({ motivo }).expect(200);
    await admin.post(`/contratos/${id}/anular`).send({ motivo }).expect(200);

    const r = await pedir<ReporteCobros>(vendedor1, 'cobros', {
      desde: dia,
      hasta: dia,
    });
    expect(r.detalle.map((d) => d.pagoId)).toEqual([primero, ultimo]);
    // De los 71 pagados: 13.21 de mora, 31.70 de interés y el resto capital.
    // El primer dólar, de otro día, cubrió mora.
    expect(r.total).toEqual({
      cantidad: 2,
      mora: '12.21',
      interes: '31.70',
      capital: '26.09',
      total: '70.00',
    });
  });

  it('cuotas vencidas: solo lo que falta, desde el día siguiente al vencimiento', async () => {
    const { id, cuotas } = await firmar(6);
    const vence = (n: number, fechaVencimiento: Date) =>
      prisma.cuota.update({
        where: { id: cuotas[n].id },
        data: { fechaVencimiento },
      });
    const rango = { desde: '2003-01-01', hasta: '2003-12-31' };
    await vence(0, new Date('2003-01-01'));
    await vence(1, new Date('2003-12-31'));
    await vence(2, new Date('2004-01-01'));
    await vence(3, sumarDias(hoy(), -1));
    await vence(4, hoy());
    // Paga completa la primera cuota.
    const primera = (await ver(id)).cuotas[0].totalPendiente;
    await cobrar(vendedor1, id, primera).expect(201);

    const delAnio = await pedir<ReporteVencidas>(
      vendedor1,
      'cuotas-vencidas',
      rango,
    );
    const segunda = (await ver(id)).cuotas[1];
    expect(delAnio.detalle).toMatchObject([
      {
        contratoId: id,
        cuota: 2,
        fechaVencimiento: '2003-12-31',
        capital: segunda.capitalPendiente,
        interes: segunda.interesPendiente,
        mora: segunda.moraPendiente,
        total: segunda.totalPendiente,
      },
    ]);
    expect(Number(segunda.moraPendiente)).toBeGreaterThan(0);

    const todas = await pedir<ReporteVencidas>(
      vendedor1,
      'cuotas-vencidas',
      {},
    );
    const propias = todas.detalle.filter((d) => d.contratoId === id);
    expect(propias.map((d) => d.cuota)).toEqual([2, 3, 4]);
    expect(propias[2].diasVencida).toBe(1);

    await admin.post(`/contratos/${id}/anular`).send({ motivo }).expect(200);
    expect(
      (await pedir<ReporteVencidas>(vendedor1, 'cuotas-vencidas', rango)).total
        .cantidad,
    ).toBe(0);
  });

  it('cada quien ve sus sucursales y los filtros se validan', async () => {
    const rango = { desde: '2005-01-01', hasta: '2005-12-31' };
    const { id } = await firmar();
    await mover(id, '2005-06-01');
    const otra = { ...rango, sucursalId: sucursales[0] };

    for (const reporte of ['ventas', 'cobros', 'cuotas-vencidas']) {
      const r = await pedir<ReporteVentas>(vendedor2, reporte, rango);
      expect(r).toMatchObject({ total: { cantidad: 0 }, detalle: [] });
      await pedir(vendedor2, reporte, otra, 403);
      await pedir(soloLectura, reporte, rango, 403);
    }
    expect(
      (await pedir<ReporteVentas>(admin, 'ventas', otra)).detalle,
    ).toMatchObject([{ contratoId: id }]);
    expect(
      (
        await pedir<ReporteVentas>(admin, 'ventas', {
          ...rango,
          sucursalId: sucursales[1],
        })
      ).total.cantidad,
    ).toBe(0);

    await pedir(admin, 'ventas', {}, 400);
    await pedir(admin, 'ventas', { ...rango, desde: '2005-02-30' }, 400);
    await pedir(admin, 'ventas', { ...rango, desde: '2006-01-01' }, 400);
    await pedir(admin, 'ventas', { ...rango, desde: '2004-12-01' }, 400);
  });
});

describe('configuración', () => {
  it('solo el administrador la cambia, y afecta a lo nuevo, no a lo firmado', async () => {
    await vendedor1
      .patch('/configuracion')
      .send({ metodoInteres: 'SALDO' })
      .expect(403);
    await admin
      .patch('/configuracion')
      .send({ metodoInteres: 'OTRO' })
      .expect(400);
    await admin.patch('/configuracion').send({ ivaPorcentaje: 13 }).expect(400);

    const firmado = await firmar();
    const pendiente = await cotizar({ dui: siguienteDui() });
    await configurar({ metodoInteres: 'SALDO' });
    const actual = await vendedor1.get('/configuracion').expect(200);
    expect(actual.body).toEqual({
      metodoInteres: 'SALDO',
      ivaPorcentaje: '13',
    });
    expect(await ver(firmado.id)).toMatchObject({
      metodoInteres: 'FIJO',
      cuota: firmado.cuota,
    });
    await vendedor1
      .post(`/cotizaciones/${pendiente.id}/firmar`)
      .send({})
      .expect(409);

    // 1300 - 135 + 35 de gastos = 1200 financiados.
    const cotizacion = await vendedor1
      .post('/cotizaciones')
      .send({
        motoId: await crearMoto(sucursales[0], '1300.00'),
        prima: '135.00',
        plazoMeses: 12,
        cliente: { nombre: 'Persona Inventada', dui: siguienteDui() },
      })
      .expect(201);
    expect(cotizacion.body).toMatchObject({
      metodoInteres: 'SALDO',
      cuota: '123.38',
      totalIntereses: '280.53',
    });
    const contrato = (
      await vendedor1
        .post(`/cotizaciones/${(cotizacion.body as { id: number }).id}/firmar`)
        .send({})
        .expect(201)
    ).body as ContratoRespuesta;
    expect(contrato.cuotas).toHaveLength(12);
    expect(contrato.cuotas[0]).toMatchObject({
      capital: '82.70',
      interes: '40.68',
    });
    await configurar({ metodoInteres: 'FIJO' });
    await cobrar(vendedor1, contrato.id, contrato.totalPendiente).expect(201);
    expect((await ver(contrato.id)).estado).toBe('FINALIZADO');
  });
});

describe('planes', () => {
  it('el administrador los cambia sin afectar los contratos firmados', async () => {
    const datos = {
      nombre: `Plan ${corrida}`,
      plazoMinimo: 60,
      plazoMaximo: 60,
      tasa: '2.5',
      primaMinimaPorcentaje: '10',
      moraPorcentaje: '5',
      gastosAdministrativos: '35.00',
      activo: true,
    };
    await vendedor1.post('/planes').send(datos).expect(403);
    await admin
      .post('/planes')
      .send({ ...datos, plazoMinimo: 61 })
      .expect(422);
    await admin
      .post('/planes')
      .send({ ...datos, plazoMinimo: 24 })
      .expect(409);
    const r = await admin.post('/planes').send(datos).expect(201);
    const planId = (r.body as { id: number }).id;
    await admin
      .post('/planes')
      .send({ ...datos, plazoMinimo: 70, plazoMaximo: 70 })
      .expect(409);

    const contrato = await firmar(60);
    const pendiente = await cotizar({ plazoMeses: 60, dui: siguienteDui() });
    await vendedor1.patch(`/planes/${planId}`).send({ tasa: '9' }).expect(403);
    await admin.patch(`/planes/${planId}`).send({ tasa: 4 }).expect(400);
    await admin.patch(`/planes/${planId}`).send({ tasa: '4' }).expect(200);

    expect(await ver(contrato.id)).toMatchObject({
      tasa: '2.5',
      cuota: contrato.cuota,
    });
    // Lo cotizado con la tasa anterior ya no se firma.
    await vendedor1
      .post(`/cotizaciones/${pendiente.id}/firmar`)
      .send({})
      .expect(409);

    await admin.patch(`/planes/${planId}`).send({ activo: false }).expect(200);
    await vendedor1
      .post('/cotizaciones')
      .send({
        motoId: await crearMoto(),
        prima: '100.00',
        plazoMeses: 60,
        cliente: { nombre: 'Persona Inventada' },
      })
      .expect(422);
  });
});
