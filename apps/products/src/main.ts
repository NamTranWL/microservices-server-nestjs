import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

import { ProductsModule } from './products.module';
import { PRODUCTS_PAKAGE } from '@app/common';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    ProductsModule,
    {
      transport: Transport.GRPC,
      options: {
        url: process.env.PRODUCTS_GRPC_URL || '0.0.0.0:50054',
        package: PRODUCTS_PAKAGE,
        loader: GRPC_LOADER_OPTIONS,
        protoPath: join(process.cwd(), 'proto', 'products.proto'),
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

void bootstrap();
