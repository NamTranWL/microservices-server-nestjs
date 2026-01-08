import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthHttpModule } from './auth/auth.module';
import { ProductsHttpModule } from './products/products.module';
import { OrdersHttpModule } from './orders/orders.module';
import { UploadModule } from './upload/upload.module';
import { UsersHttpModule } from './users/users.module';
import { RatingsHttpModule } from './ratings/ratings.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AuthHttpModule,
    ProductsHttpModule,
    OrdersHttpModule,
    UploadModule,
    UsersHttpModule,
    RatingsHttpModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
