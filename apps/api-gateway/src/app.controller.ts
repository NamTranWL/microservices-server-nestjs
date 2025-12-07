import { Controller, Get, Query } from '@nestjs/common';
import { UsersClient } from './users.client';
import { firstValueFrom } from 'rxjs';

@Controller()
export class AppController {
  constructor(private readonly usersClient: UsersClient) {}

  @Get('users')
  async getUser(@Query('id') id: string) {
    return firstValueFrom(this.usersClient.send('getUser', { id }));
  }
}
