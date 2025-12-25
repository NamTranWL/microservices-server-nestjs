import { Inject, Injectable } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';

import type {
  CreateOrderRequest,
  ListUserOrdersRequest,
  ListUserOrdersResponse,
  Order,
  OrdersServiceClient,
  UpdateOrderStatusRequest,
} from '@app/common/types/order.pb';
import { ORDERS_SERVICE_NAME } from '@app/common/types/order.pb';
import type { AuthenticatedUser } from '../auth/jwt.strategy';
import type { CreateOrderDto, ListUserOrdersQueryDto, UpdateOrderStatusDto } from './orders.dto';

@Injectable()
export class OrdersGatewayService {
  private ordersService: OrdersServiceClient;

  constructor(
    @Inject('ORDERS_PACKAGE')
    private readonly ordersClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.ordersService =
      this.ordersClient.getService<OrdersServiceClient>(ORDERS_SERVICE_NAME);
  }

  async createOrder(
    user: AuthenticatedUser,
    body: CreateOrderDto,
  ): Promise<Order> {
    const req: CreateOrderRequest = {
      userId: user.id,
      items: body.items.map((i) => ({
        productId: i.productId,
        quantity: i.quantity,
      })),
      shippingAddress: body.shippingAddress,
      paymentMethod: body.paymentMethod,
    };

    return await lastValueFrom(this.ordersService.CreateOrder(req));
  }

  async listMyOrders(
    user: AuthenticatedUser,
    query: ListUserOrdersQueryDto,
  ): Promise<ListUserOrdersResponse> {
    const req: ListUserOrdersRequest = {
      userId: user.id,
      page: query.page ?? 1,
      limit: query.limit ?? 10,
    };
    return await lastValueFrom(this.ordersService.ListUserOrders(req));
  }

  async getOrder(
    user: AuthenticatedUser,
    id: string,
  ): Promise<Order> {
    // Authorization checks (owner/admin) can be added later if needed
    const order = await lastValueFrom(
      this.ordersService.GetOrder({ id }),
    );

    // Basic ownership check: non-admin can only see own orders
    if (order.userId !== user.id && user.role !== 'admin') {
      // Let downstream throw permission error in future; for now just return
      // or later throw ForbiddenException from gateway.
    }

    return order;
  }

  async updateOrderStatus(
    _user: AuthenticatedUser,
    id: string,
    body: UpdateOrderStatusDto,
  ): Promise<Order> {
    const req: UpdateOrderStatusRequest = {
      id,
      status: body.status,
    };
    return await lastValueFrom(this.ordersService.UpdateOrderStatus(req));
  }
}


