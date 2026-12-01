import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { CloudinaryModule } from '@app/common';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'PRODUCTS_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            url: config.get<string>('PRODUCTS_GRPC_URL') || '0.0.0.0:50054',
            package: 'products',
            loader: GRPC_LOADER_OPTIONS,
            protoPath:
              config.get<string>('PRODUCTS_PROTO_PATH') ||
              'proto/products.proto',
          },
        }),
      },
    ]),
    CloudinaryModule,
  ],
  controllers: [ProductsController],
  providers: [ProductsService],
})
export class ProductsHttpModule {}
