import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { ResponseInterceptor } from './common/response.interceptor';
import { HttpExceptionFilter } from './common/http-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');

  // Đăng ký Global Interceptor để format success responses
  app.useGlobalInterceptors(new ResponseInterceptor());

  // Đăng ký Global Exception Filter để format error responses
  app.useGlobalFilters(new HttpExceptionFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // chỉ nhận các field có trong DTO
      forbidNonWhitelisted: true, // thừa field thì báo lỗi
      transform: true, // tự convert kiểu (string -> number, enum, ...)
    }),
  );
  app.enableCors({
    origin: ['http://localhost:3000'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    credentials: true,
  });

  await app.listen(8080);
}

void bootstrap();
