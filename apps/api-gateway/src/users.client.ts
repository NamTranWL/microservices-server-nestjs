import {
  ClientProxy,
  ClientProxyFactory,
  Transport,
} from '@nestjs/microservices';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

@Injectable()
export class UsersClient implements OnModuleInit, OnModuleDestroy {
  private client: ClientProxy;

  onModuleInit() {
    this.client = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 4001 },
    });
  }

  onModuleDestroy() {
    return this.client.close();
  }

  send(pattern: any, data: any) {
    return this.client.send(pattern, data);
  }
}
