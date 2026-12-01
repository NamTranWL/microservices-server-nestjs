import { join } from 'path';

import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

import { RatingsModule } from './ratings.module';
import { GrpcExceptionsFilter } from '@app/common/grpc-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    RatingsModule,
    {
      transport: Transport.GRPC,
      options: {
        url: process.env.RATINGS_GRPC_URL || '0.0.0.0:50056',
        package: 'ratings',
        protoPath: join(process.cwd(), 'proto', 'ratings.proto'),
      },
    },
  );

  app.useGlobalFilters(new GrpcExceptionsFilter());

  await app.listen();
}

void bootstrap();
