import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';

import type {
  CreateOrderRequest,
  ListUserOrdersRequest,
  ListUserOrdersResponse,
  ListShopOrdersRequest,
  Order,
  OrdersServiceClient,
  UpdateOrderStatusRequest,
} from '@app/common/types/order.pb';
import { ORDERS_SERVICE_NAME } from '@app/common/types/order.pb';
import type { AuthenticatedUser } from '../auth/jwt.strategy';
import {
  CreateOrderDto,
  ListUserOrdersQueryDto,
  UpdateOrderStatusDto,
} from './orders.dto';
import { BaseGatewayService, type GrpcError } from '@app/common';

@Injectable()
export class OrdersGatewayService
  extends BaseGatewayService
  implements OnModuleInit
{
  private ordersService: OrdersServiceClient;

  constructor(
    @Inject('ORDERS_PACKAGE')
    private readonly ordersClient: ClientGrpc,
  ) {
    super(OrdersGatewayService.name);
  }

  onModuleInit() {
    this.ordersService =
      this.ordersClient.getService<OrdersServiceClient>(ORDERS_SERVICE_NAME);
  }

  async createOrder(
    user: AuthenticatedUser,
    body: CreateOrderDto,
  ): Promise<Order> {
    try {
      const req: CreateOrderRequest = {
        userId: user.id,
        items: body.items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
        })),
        paymentMethod: body.paymentMethod,
      };

      return await lastValueFrom(this.ordersService.CreateOrder(req));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async listMyOrders(
    user: AuthenticatedUser,
    query: ListUserOrdersQueryDto,
  ): Promise<ListUserOrdersResponse> {
    try {
      const req: ListUserOrdersRequest = {
        userId: user.id,
        page: query.page ?? 1,
        limit: query.limit ?? 10,
      };
      return await lastValueFrom(this.ordersService.ListUserOrders(req));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async getOrder(user: AuthenticatedUser, id: string): Promise<Order> {
    try {
      // Authorization checks (owner/admin) can be added later if needed
      const order = await lastValueFrom(this.ordersService.GetOrder({ id }));

      // Basic ownership check: non-admin can only see own orders
      if (order.userId !== user.id && user.role !== 'admin') {
        // Let downstream throw permission error in future; for now just return
        // or later throw ForbiddenException from gateway.
      }

      return order;
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async listShopOrders(
    shopOwnerId: string,
    query: ListUserOrdersQueryDto,
  ): Promise<ListUserOrdersResponse> {
    try {
      const req: ListShopOrdersRequest = {
        shopOwnerId,
        page: query.page ?? 1,
        limit: query.limit ?? 10,
      };
      return await lastValueFrom(this.ordersService.ListShopOrders(req));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }

  async updateOrderStatus(
    user: AuthenticatedUser,
    id: string,
    body: UpdateOrderStatusDto,
  ): Promise<Order> {
    try {
      const req: UpdateOrderStatusRequest = {
        id,
        status: body.status,
        shopOwnerId: user.id,
      };
      return await lastValueFrom(this.ordersService.UpdateOrderStatus(req));
    } catch (error) {
      this.handleGrpcError(error as GrpcError);
    }
  }
}
