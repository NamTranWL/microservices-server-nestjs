// apps/email/src/main.ts
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

import { EmailModule } from './email.module';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    EmailModule,
    {
      transport: Transport.GRPC,
      options: {
        package: 'email',
        protoPath: process.env.EMAIL_PROTO_PATH || 'proto/email.proto',
        url: process.env.EMAIL_GRPC_URL || '0.0.0.0:50053',
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

bootstrap();
