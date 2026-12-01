import { Controller } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { OrdersService } from './orders.service';
import type {
  CreateOrderRequest,
  GetOrderRequest,
  ListUserOrdersRequest,
  ListUserOrdersResponse,
  ListShopOrdersRequest,
  Order,
  UpdateOrderStatusRequest,
} from '@app/common/types/order.pb';
import { ORDERS_SERVICE_NAME } from '@app/common/types/order.pb';

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @GrpcMethod(ORDERS_SERVICE_NAME, 'CreateOrder')
  async CreateOrder(data: CreateOrderRequest): Promise<Order> {
    return this.ordersService.createOrder(data);
  }

  @GrpcMethod(ORDERS_SERVICE_NAME, 'GetOrder')
  async GetOrder(data: GetOrderRequest): Promise<Order> {
    return this.ordersService.getOrder(data.id);
  }

  @GrpcMethod(ORDERS_SERVICE_NAME, 'ListUserOrders')
  async ListUserOrders(
    data: ListUserOrdersRequest,
  ): Promise<ListUserOrdersResponse> {
    return this.ordersService.listUserOrders(data);
  }

  @GrpcMethod(ORDERS_SERVICE_NAME, 'ListShopOrders')
  async ListShopOrders(
    data: ListShopOrdersRequest,
  ): Promise<ListUserOrdersResponse> {
    return this.ordersService.listShopOrders(data);
  }

  @GrpcMethod(ORDERS_SERVICE_NAME, 'UpdateOrderStatus')
  async UpdateOrderStatus(data: UpdateOrderStatusRequest): Promise<Order> {
    return this.ordersService.updateOrderStatus(
      data.id,
      data.status,
      data.shopOwnerId,
    );
  }
}
