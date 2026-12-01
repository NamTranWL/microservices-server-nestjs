import { join } from 'node:path';

import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ClientsModule, Transport } from '@nestjs/microservices';
import type { StringValue } from 'ms';
import { AuthGatewayController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { RolesGuard } from './roles.guard';
import { AuthGatewayService } from './auth.service';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'AUTH_PACKAGE',
        transport: Transport.GRPC,
        options: {
          package: 'auth',
          loader: GRPC_LOADER_OPTIONS,
          protoPath: join(
            process.cwd(),
            process.env.AUTH_PROTO_PATH || 'proto/auth.proto',
          ),
          url: process.env.AUTH_GRPC_URL || '0.0.0.0:50051',
        },
      },
      {
        name: 'USERS_PACKAGE',
        transport: Transport.GRPC,
        options: {
          package: 'users',
          loader: GRPC_LOADER_OPTIONS,
          protoPath: join(
            process.cwd(),
            process.env.USERS_PROTO_PATH || 'proto/users.proto',
          ),
          url: process.env.USERS_GRPC_URL || '0.0.0.0:50052',
        },
      },
    ]),
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'changeme',
      signOptions: {
        expiresIn: (process.env.JWT_EXPIRES_IN ?? '3h') as StringValue,
      },
    }),
  ],
  controllers: [AuthGatewayController],
  providers: [JwtStrategy, RolesGuard, AuthGatewayService],
})
export class AuthHttpModule {}
