import { join } from 'path';

import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

import { OrdersModule } from './orders.module';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    OrdersModule,
    {
      transport: Transport.GRPC,
      options: {
        url: process.env.ORDERS_GRPC_URL || '0.0.0.0:50055',
        package: 'orders',
        loader: GRPC_LOADER_OPTIONS,
        protoPath: join(process.cwd(), 'proto', 'orders.proto'),
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

void bootstrap();
