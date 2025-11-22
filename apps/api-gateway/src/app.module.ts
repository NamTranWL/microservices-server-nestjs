import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuthHttpModule } from './auth/auth.module';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), AuthHttpModule],
})
export class AppModule {}
