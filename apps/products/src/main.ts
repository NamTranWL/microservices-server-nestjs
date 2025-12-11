import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { join } from 'path';

import { ProductsModule } from './products.module';
import { GrpcExceptionsFilter } from './grpc-exceptions.filter';
import { PRODUCTS_PAKAGE } from '@app/common';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    ProductsModule,
    {
      transport: Transport.GRPC,
      options: {
        url: '0.0.0.0:50054',
        package: PRODUCTS_PAKAGE,
        protoPath: join(process.cwd(), 'proto', 'products.proto'),
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

bootstrap();
