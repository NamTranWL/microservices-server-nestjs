import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ClientsModule, Transport } from '@nestjs/microservices';

import { AuthGrpcController } from './auth.controller';
import { AuthService } from './auth.service';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory(config: ConfigService) {
        return {
          secret: config.get<string>('JWT_SECRET'),
          signOptions: { expiresIn: '1h' },
        };
      },
    }),
    ClientsModule.registerAsync([
      {
        name: 'USERS_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory(config: ConfigService) {
          return {
            transport: Transport.GRPC,
            options: {
              url: config.get<string>('USERS_GRPC_URL'),
              package: 'users',
              loader: GRPC_LOADER_OPTIONS,
              protoPath: config.get<string>('USERS_PROTO_PATH'),
            },
          };
        },
      },
    ]),
  ],
  controllers: [AuthGrpcController],
  providers: [AuthService],
})
export class AuthModule {}
