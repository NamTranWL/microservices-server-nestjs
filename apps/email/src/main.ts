// apps/email/src/main.ts
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

import { EmailModule } from './email.module';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    EmailModule,
    {
      transport: Transport.GRPC,
      options: {
        package: 'email',
        loader: GRPC_LOADER_OPTIONS,
        protoPath: process.env.EMAIL_PROTO_PATH || 'proto/email.proto',
        url: process.env.EMAIL_GRPC_URL || '0.0.0.0:50053',
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

void bootstrap();
