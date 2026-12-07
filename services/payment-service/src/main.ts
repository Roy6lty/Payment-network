import './telemetry.js';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getTelemetryLogger, stopTelemetry } from '@app/telemetry';
import { AppModule } from './app.module.js';

async function bootstrap() {
  Logger.overrideLogger(getTelemetryLogger());

  const app = await NestFactory.create(AppModule);
  await app.listen(Number(process.env.PORT ?? 3003));
}

async function shutdown() {
  await stopTelemetry();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());

await bootstrap();
