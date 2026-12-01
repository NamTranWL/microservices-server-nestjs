import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { UsersShopController } from './users-shop.controller';
import { UsersProfileController } from './users-profile.controller';
import { UsersAddressController } from './users-address.controller';
import { UsersService } from './users.service';
import { CloudinaryModule } from '@app/common';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'USERS_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            url: config.get<string>('USERS_GRPC_URL') || '0.0.0.0:50053',
            package: 'users',
            loader: GRPC_LOADER_OPTIONS,
            protoPath:
              config.get<string>('USERS_PROTO_PATH') || 'proto/users.proto',
          },
        }),
      },
    ]),
    CloudinaryModule,
  ],
  controllers: [
    UsersShopController,
    UsersProfileController,
    UsersAddressController,
  ],
  providers: [UsersService],
})
export class UsersHttpModule {}
