import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';

import { AuthGatewayController } from './auth-gateway.controller';
import { JwtStrategy } from './auth/jwt.strategy';
import { RolesGuard } from './auth/roles.guard';
import { AuthGatewayService } from './auth-gateway.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ClientsModule.registerAsync([
      {
        name: 'AUTH_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory(config: ConfigService) {
          return {
            transport: Transport.GRPC,
            options: {
              url: config.get<string>('AUTH_GRPC_URL'),
              package: 'auth',
              protoPath: config.get<string>('AUTH_PROTO_PATH'),
            },
          };
        },
      },
      {
        name: 'USERS_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory(config: ConfigService) {
          return {
            transport: Transport.GRPC,
            options: {
              url: config.get<string>('USERS_GRPC_URL') || '0.0.0.0:50052',
              package: 'users',
              protoPath: config.get<string>('USERS_PROTO_PATH'),
            },
          };
        },
      },
    ]),
  ],
  controllers: [AuthGatewayController],
  providers: [JwtStrategy, RolesGuard, AuthGatewayService],
})
export class AppModule {}
