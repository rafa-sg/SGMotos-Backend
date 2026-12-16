import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configurarApp } from '../src/configurar-app.js';
import { cifrarClave } from '../src/modules/auth/clave.js';
import {
  INTENTOS_POR_CONEXION,
  INTENTOS_POR_USUARIO,
} from '../src/modules/auth/limite-login.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const CLAVE = 'clave-solo-de-prueba';
const corrida = randomUUID().slice(0, 8);
const ana = `ana-${corrida}`;
const beto = `beto-${corrida}`;

let app: INestApplication<App>;

// Cada prueba levanta su propia API, con los contadores en cero.
async function levantar() {
  const modulo = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = modulo.createNestApplication();
  configurarApp(app);
  await app.init();
}

const entrar = (usuario: unknown, clave: string, ip = '203.0.113.1') =>
  request(app.getHttpServer())
    .post('/auth/login')
    .set('X-Forwarded-For', ip)
    .send({ usuario, clave });

async function fallar(veces: number, usuario: (i: number) => string) {
  for (let i = 0; i < veces; i++) {
    await entrar(usuario(i), 'incorrecta', `203.0.113.${i + 1}`).expect(401);
  }
}

beforeAll(async () => {
  await levantar();
  const prisma = app.get(PrismaService);
  const rol = await prisma.rol.create({ data: { nombre: `Rol ${corrida}` } });
  const { id: empresaId } = await prisma.empresa.create({
    data: { nombre: `Empresa ${corrida}` },
  });
  const claveHash = await cifrarClave(CLAVE);
  await prisma.usuario.createMany({
    data: [ana, beto].map((usuario) => ({
      usuario,
      nombre: usuario,
      claveHash,
      rolId: rol.id,
      empresaId,
    })),
  });
  await app.close();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

it('bloquea al usuario aunque cambie mayúsculas, espacios o X-Forwarded-For', async () => {
  await levantar();
  const formas = [ana, ana.toUpperCase(), ` ${ana} `];
  await fallar(INTENTOS_POR_USUARIO, (i) => formas[i % formas.length]);

  const r = await entrar(ana, CLAVE).expect(429);
  expect((r.body as { message: string }).message).toBe(
    'Demasiados intentos. Vuelve a probar en 15 minutos',
  );
  expect(r.headers['set-cookie']).toBeUndefined();
  // Otra persona de la misma sucursal sí puede entrar.
  await entrar(beto, CLAVE).expect(200);
});

it('frena a quien prueba muchos usuarios y solo limita el login', async () => {
  await levantar();
  await fallar(INTENTOS_POR_CONEXION, (i) => `nadie${i}-${corrida}`);
  await entrar(beto, CLAVE).expect(429);
  await request(app.getHttpServer()).get('/auth/yo').expect(401);
});

it('un cuerpo inválido también cuenta y no rompe la API', async () => {
  await levantar();
  for (let i = 0; i < INTENTOS_POR_USUARIO; i++) {
    await entrar({ raro: true }, CLAVE).expect(400);
  }
  await entrar(null, CLAVE).expect(429);
  await request(app.getHttpServer()).post('/auth/login').expect(429);
});

it('detrás de un proxy confiable, cada conexión tiene su propio límite', async () => {
  vi.stubEnv('PROXY_CONFIABLE', 'loopback');
  await levantar();
  for (let i = 0; i < INTENTOS_POR_USUARIO; i++) {
    await entrar(ana, 'incorrecta').expect(401);
  }
  await entrar(ana, CLAVE).expect(429);
  await entrar(ana, CLAVE, '203.0.113.2').expect(200);
});
