import {
  Controller,
  Get,
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppController } from '../../app.controller';
import { AppService } from '../../app.service';
import { DomainExceptionFilter } from '../errors/domain-exception.filter';
import { getRequestId } from './request-id.als';
import { RequestIdMiddleware } from './request-id.middleware';

@Controller('probe')
class ProbeController {
  @Get()
  probe(): { requestId: string | undefined } {
    return { requestId: getRequestId() };
  }
}

@Module({
  controllers: [AppController, ProbeController],
  providers: [AppService],
})
class RequestIdTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('RequestIdMiddleware', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [RequestIdTestModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('generates a UUID-shaped X-Request-Id when header is missing', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);

    const id = res.headers['x-request-id'];
    expect(typeof id).toBe('string');
    expect(id).toMatch(UUID_RE);
  });

  it('echoes a provided non-empty X-Request-Id unchanged', async () => {
    const custom = 'demo-request-id-42';
    const res = await request(app.getHttpServer())
      .get('/health')
      .set('X-Request-Id', custom)
      .expect(200);

    expect(res.headers['x-request-id']).toBe(custom);
  });

  it('makes requestId available via ALS for handlers', async () => {
    const custom = 'als-probe-id';
    const res = await request(app.getHttpServer())
      .get('/probe')
      .set('X-Request-Id', custom)
      .expect(200);

    expect(res.body).toEqual({ requestId: custom });
    expect(res.headers['x-request-id']).toBe(custom);
  });

  it('treats blank X-Request-Id as missing and generates a UUID', async () => {
    const res = await request(app.getHttpServer())
      .get('/health')
      .set('X-Request-Id', '   ')
      .expect(200);

    expect(res.headers['x-request-id']).toMatch(UUID_RE);
  });
});
