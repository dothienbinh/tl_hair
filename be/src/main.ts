import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { static as serveStatic } from 'express';
import { resolve } from 'node:path';
import { AppModule } from './app.module';
import { jsonBodyParser, urlencodedBodyParser } from './body-parsers';
import { validationMessages } from './validation/validation-messages';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.use(jsonBodyParser());
  app.use(urlencodedBodyParser());
  const config = app.get(ConfigService);
  const frontendOrigins = config
    .get<string>('FRONTEND_ORIGIN', 'http://localhost:3001')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: frontendOrigins,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Api-Key'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) => new BadRequestException(validationMessages(errors)),
    }),
  );

  const port = config.get<number>('PORT', 3000);
  const uploadRoot = resolve(process.cwd(), config.get<string>('UPLOAD_DIR', 'uploads'));
  app.use('/uploads/pricing-reference', (_request, response) => response.status(404).end());
  app.use('/uploads', serveStatic(uploadRoot, { index: false, fallthrough: false }));
  await app.listen(port);
  console.log(`TL Hair Outreach API running on http://localhost:${port}`);
}

bootstrap();
