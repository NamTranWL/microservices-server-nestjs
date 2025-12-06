import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';

import { AuthGatewayController } from './auth-gateway.controller';
import { JwtStrategy } from './auth/jwt.strategy';
import { RolesGuard } from './auth/roles.guard';
import { AuthGatewayService } from './auth-gateway.service';
import { ProductsGatewayController } from './products-gateway.controller';
import { ProductsGatewayService } from './products-gateway.service';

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
      {
        name: 'PRODUCTS_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory(config: ConfigService) {
          return {
            transport: Transport.GRPC,
            options: {
              url: config.get<string>('PRODUCTS_GRPC_URL') || '0.0.0.0:50054',
              package: 'products',
              protoPath:
                config.get<string>('PRODUCTS_PROTO_PATH') ||
                'proto/products.proto',
            },
          };
        },
      },
    ]),
  ],
  controllers: [AuthGatewayController, ProductsGatewayController],
  providers: [
    JwtStrategy,
    RolesGuard,
    AuthGatewayService,
    ProductsGatewayService,
  ],
})
export class AppModule {}
