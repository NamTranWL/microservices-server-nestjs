import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

import { UsersModule } from './users.module';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    UsersModule,
    {
      transport: Transport.GRPC,
      options: {
        url: process.env.USERS_GRPC_URL || '0.0.0.0:50052',
        package: 'users',
        loader: GRPC_LOADER_OPTIONS,
        protoPath: join(process.cwd(), 'proto', 'users.proto'),
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

void bootstrap();
