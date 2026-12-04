import 'reflect-metadata';
import './common/env/preload-env';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { assertProductionSecretsConfigured } from './common/env/secrets';

async function bootstrap() {
  assertProductionSecretsConfigured();
  const app = await NestFactory.create(AppModule, { rawBody: true });

  const httpInstance = app.getHttpAdapter().getInstance() as { set?: (k: string, v: unknown) => void };
  httpInstance?.set?.('trust proxy', 1);
  app.enableShutdownHooks();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());

  const allowedOrigins = Array.from(
    new Set(
      [
        ...(process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001,http://localhost:3002').split(','),
        process.env.WEB_APP_URL || '',
        process.env.NEXT_PUBLIC_WEB_URL || '',
      ]
        .map((o) => o.trim().replace(/\/$/, ''))
        .filter(Boolean),
    ),
  );

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-organisation-id'],
  });

  app.setGlobalPrefix('api/v1');

  if (process.env.NODE_ENV !== 'production' || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('AGENT ON DEAL — Agent-to-Agent & Real Estate Platform API')
      .setDescription('Unified REST API for Agent Portal, Super Admin Operations, and Public Network Gateway')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const doc = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, doc);
  }

  const port = Number(process.env.PORT || process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`AGENT ON DEAL API listening on http://localhost:${port}/api/v1`);
}

bootstrap().catch((err) => {
  console.error('Fatal API startup error:', err);
  process.exit(1);
});
