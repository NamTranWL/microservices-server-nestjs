import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { UsersClient } from './users.client';

@Module({
  controllers: [AppController],
  providers: [UsersClient],
})
export class AppModule {}
