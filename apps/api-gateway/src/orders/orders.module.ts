import { join } from 'path';

import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';

import { OrdersHttpController } from './orders.controller';
import { OrdersGatewayService } from './orders.service';
import { GRPC_LOADER_OPTIONS } from '@app/common/grpc-loader';

@Module({
  imports: [
    ClientsModule.register([
      {
        name: 'ORDERS_PACKAGE',
        transport: Transport.GRPC,
        options: {
          package: 'orders',
          loader: GRPC_LOADER_OPTIONS,
          protoPath: join(
            process.cwd(),
            process.env.ORDERS_PROTO_PATH || 'proto/orders.proto',
          ),
          url: process.env.ORDERS_GRPC_URL || '0.0.0.0:50055',
        },
      },
    ]),
  ],
  controllers: [OrdersHttpController],
  providers: [OrdersGatewayService],
})
export class OrdersHttpModule {}
