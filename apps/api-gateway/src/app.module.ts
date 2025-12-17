import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthHttpModule } from './auth/auth.module';
import { ProductsHttpModule } from './products/products.module';
import { OrdersHttpModule } from './orders/orders.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AuthHttpModule,
    ProductsHttpModule,
    OrdersHttpModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
