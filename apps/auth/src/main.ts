import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

import { AuthModule } from './auth.module';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AuthModule,
    {
      transport: Transport.GRPC,
      options: {
        package: 'auth',
        loader: GRPC_LOADER_OPTIONS,
        protoPath: process.env.AUTH_PROTO_PATH || 'proto/auth.proto',
        url: process.env.AUTH_GRPC_URL || '0.0.0.0:50051',
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

void bootstrap();
