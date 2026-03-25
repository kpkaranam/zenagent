import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { validateEnv } from './config/index.js';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';
import { TimingInterceptor } from './common/interceptors/timing.interceptor.js';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';

async function bootstrap(): Promise<void> {
  // Validate all environment variables before the application starts.
  // This will exit the process with a helpful error message if any required
  // variable is missing or malformed.
  const env = validateEnv();

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: true }),
  );

  app.enableCors();

  // Global API version prefix
  app.setGlobalPrefix('v1');

  // Global exception filter — must be registered before interceptors so that
  // exceptions thrown during the interceptor pipeline are also caught.
  app.useGlobalFilters(new HttpExceptionFilter());

  // Global interceptors (outermost first):
  //   TimingInterceptor  → starts the clock early, appends X-Response-Time last
  //   LoggingInterceptor → logs request/response lines
  //   ResponseInterceptor → wraps success payloads in { success, data } envelope
  app.useGlobalInterceptors(
    new TimingInterceptor(),
    new LoggingInterceptor(),
    new ResponseInterceptor(),
  );

  await app.listen(env.PORT, '0.0.0.0');

  console.log(`ZenAgent API server running on port ${env.PORT}`);
}

bootstrap();
