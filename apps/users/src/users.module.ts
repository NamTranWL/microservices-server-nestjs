import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ClientsModule, Transport } from '@nestjs/microservices';

import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { User, UserSchema } from './schemas/user.schema';
import { Shop, ShopSchema } from './schemas/shop.schema';
import { Address, AddressSchema } from './schemas/address.shema';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory(config: ConfigService) {
        const uri = config.get<string>('MONGO_URI');
        if (!uri) {
          throw new Error('MONGO_URI is not defined');
        }
        return {
          uri,
        };
      },
    }),
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Shop.name, schema: ShopSchema },
      { name: Address.name, schema: AddressSchema },
    ]),
    ClientsModule.registerAsync([
      {
        name: 'EMAIL_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory(config: ConfigService) {
          return {
            transport: Transport.GRPC,
            options: {
              url: config.get<string>('EMAIL_GRPC_URL') || '0.0.0.0:50053',
              package: 'email',
              loader: GRPC_LOADER_OPTIONS,
              protoPath:
                config.get<string>('EMAIL_PROTO_PATH') || 'proto/email.proto',
            },
          };
        },
      },
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
