import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,            // chỉ nhận các field có trong DTO
      forbidNonWhitelisted: true, // thừa field thì báo lỗi
      transform: true,            // tự convert kiểu (string -> number, enum, ...)
    }),
  );

  await app.listen(8080);
}

bootstrap();