import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { carpetaArchivos, RUTA_ARCHIVOS } from './common/archivos.js';
import { COOKIE_SESION } from './modules/auth/acceso.guard.js';

/** Lo comparten el servidor y las pruebas. */
export function configurarApp(app: INestApplication) {
  const config = app.get(ConfigService);
  // Sin esto, detrás de un proxy todos parecen la misma conexión.
  const proxy = config.get<string>('PROXY_CONFIABLE');
  if (proxy) (app as NestExpressApplication).set('trust proxy', proxy);
  app.use(cookieParser());
  // Fotos subidas, como las de las sucursales. Son públicas.
  (app as NestExpressApplication).useStaticAssets(carpetaArchivos(), {
    prefix: RUTA_ARCHIVOS,
    index: false,
    dotfiles: 'deny',
    fallthrough: false,
  });
  app.enableCors({
    origin: config.get<string>('CORS_ORIGIN', 'http://localhost:3000'),
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (config.get('NODE_ENV') !== 'production') {
    const documento = new DocumentBuilder()
      .setTitle('SGMotos API')
      .setDescription(
        'El dinero va como texto ("1250.50"). Inicia sesión en /auth/login para probar.',
      )
      .addCookieAuth(COOKIE_SESION)
      .build();
    SwaggerModule.setup('docs', app, () =>
      SwaggerModule.createDocument(app, documento),
    );
  }
}
