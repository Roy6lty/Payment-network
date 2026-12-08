import './telemetry.js';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getTelemetryLogger, stopTelemetry } from '@app/telemetry';
import { AppModule } from './app.module.js';
import { configureHttp } from './configure-app.js';

async function bootstrap() {
  Logger.overrideLogger(getTelemetryLogger());

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  configureHttp(app);
  await app.listen(Number(process.env.PORT ?? 3001));
}

async function shutdown() {
  await stopTelemetry();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());

await bootstrap();
