import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configurarApp } from './configurar-app.js';
import { ColaDteService } from './modules/dte/cola.service.js';
import { leerAmbiente } from './modules/dte/ambiente.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configurarApp(app);
  // Falla al arrancar si producción quedó a medio configurar.
  leerAmbiente(process.env);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3001);
  app.get(ColaDteService).iniciar();
}
await bootstrap();
