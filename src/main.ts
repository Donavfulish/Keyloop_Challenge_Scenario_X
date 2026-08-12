import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './common/errors/domain-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new DomainExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Unified Service Scheduler')
    .setDescription(
      'Scenario A — Unified Service Scheduler (backend-only). ' +
        'Four APIs: POST /appointments (create re-checks capacity under pessimistic ' +
        'FOR UPDATE locks in one transaction), GET /availability (read-only preview — ' +
        'not a reservation), GET /appointments/:id, GET /appointments (list-by-day). ' +
        'Optional request header X-Request-Id is honored when present; otherwise a UUID ' +
        'is generated. The same id is returned on every response. Booking metrics: GET /metrics.',
    )
    .setVersion('0.0.1')
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-Request-Id',
        description:
          'Optional correlation id. Echoed on every response; generated if omitted.',
      },
      'X-Request-Id',
    )
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api', app, document);

  const config = app.get(ConfigService);
  const port = config.get<number>('PORT', 3000);
  await app.listen(port);
}

void bootstrap();
