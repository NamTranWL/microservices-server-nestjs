import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';

import { AuthModule } from './auth.module';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AuthModule,
    {
      transport: Transport.GRPC,
      options: {
        package: 'auth',
        protoPath: process.env.AUTH_PROTO_PATH || 'proto/auth.proto',
        url: process.env.AUTH_GRPC_URL || '0.0.0.0:50051',
      },
    },
  );

  await app.listen();
}

bootstrap();
