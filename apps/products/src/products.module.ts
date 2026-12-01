import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';

import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { Product, ProductSchema } from './product.schema';
import {
  StockReservation,
  StockReservationSchema,
} from './stock/stock-reservation.schema';
import { StockReservationService } from './stock/stock-reservation.service';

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
      { name: Product.name, schema: ProductSchema },
      { name: StockReservation.name, schema: StockReservationSchema },
    ]),
  ],
  controllers: [ProductsController],
  providers: [ProductsService, StockReservationService],
})
export class ProductsModule {}
