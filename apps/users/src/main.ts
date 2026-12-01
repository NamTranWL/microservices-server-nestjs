import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

import { UsersModule } from './users.module';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    UsersModule,
    {
      transport: Transport.GRPC,
      options: {
        url: '0.0.0.0:50052',
        package: 'users',
        protoPath: join(process.cwd(), 'proto', 'users.proto'),
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

void bootstrap();
