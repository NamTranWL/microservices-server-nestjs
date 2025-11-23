// apps/email/src/main.ts
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

import { EmailModule } from './email.module';
import { GrpcExceptionsFilter } from './grpc-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    EmailModule,
    {
      transport: Transport.GRPC,
      options: {
        package: 'email',
        protoPath: join(__dirname, '../proto/email.proto'),
        url: '0.0.0.0:50053',
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

bootstrap();
