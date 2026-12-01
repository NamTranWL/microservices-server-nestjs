import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ScheduleModule } from '@nestjs/schedule';

import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { Order, OrderSchema } from './schemas/order.schema';
import {
  ProcessedEvent,
  ProcessedEventSchema,
} from './schemas/processed-event.schema';
import { OrderSagaService } from './saga/order-saga.service';
import { OrderSweeper } from './saga/order-sweeper';
import { PaymentEventsConsumer } from './saga/payment-events.consumer';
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
      { name: Order.name, schema: OrderSchema },
      { name: ProcessedEvent.name, schema: ProcessedEventSchema },
    ]),
    ScheduleModule.forRoot(),
    ClientsModule.registerAsync([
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
              loader: GRPC_LOADER_OPTIONS,
              protoPath:
                config.get<string>('PRODUCTS_PROTO_PATH') ||
                'proto/products.proto',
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
              loader: GRPC_LOADER_OPTIONS,
              protoPath:
                config.get<string>('USERS_PROTO_PATH') || 'proto/users.proto',
            },
          };
        },
      },
      {
        name: 'PAYMENTS_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory(config: ConfigService) {
          return {
            transport: Transport.GRPC,
            options: {
              url: config.get<string>('PAYMENT_GRPC_URL') || 'localhost:50057',
              package: 'payments',
              loader: GRPC_LOADER_OPTIONS,
              protoPath:
                config.get<string>('PAYMENT_PROTO_PATH') ||
                'proto/payments.proto',
            },
          };
        },
      },
    ]),
  ],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrderSagaService,
    OrderSweeper,
    PaymentEventsConsumer,
  ],
})
export class OrdersModule {}
