import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function start(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true, // Webhook signatures are computed over the exact bytes received.
  });
  const env = configureApp(app);
  await app.listen(env.PORT, '0.0.0.0');
}

// No top-level await: Hostinger loads this file with require(), which refuses modules that use it.
start().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
