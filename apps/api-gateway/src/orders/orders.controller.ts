import {
  Body,
  Controller,
  Get,
  Headers,
  Ip,
  Param,
  Post,
  Query,
  Req,
  Put,
} from '@nestjs/common';

import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Auth } from '../auth/auth.decorator';
import { OrdersGatewayService } from './orders.service';
import { IDEMPOTENCY_KEY_HEADER, parseIdempotencyKey } from './idempotency-key';
import {
  CreateOrderDto,
  ListUserOrdersQueryDto,
  UpdateOrderStatusDto,
} from './orders.dto';

@Controller('orders')
export class OrdersHttpController {
  constructor(private readonly ordersService: OrdersGatewayService) {}

  /**
   * Requires an `Idempotency-Key` header (e.g. a UUID generated per checkout).
   * Retrying with the same key returns the same order instead of a new one.
   * The response carries `paymentUrl`: redirect the buyer there, then poll
   * GET /orders/:id until the status is PAID or CANCELLED.
   */
  @Post()
  @Auth()
  async create(
    @Req() req: AuthenticatedRequest,
    @Headers(IDEMPOTENCY_KEY_HEADER) idempotencyKey: string | undefined,
    @Body() body: CreateOrderDto,
    @Ip() clientIp: string,
  ) {
    return this.ordersService.createOrder(
      req.user,
      body,
      parseIdempotencyKey(idempotencyKey),
      clientIp,
    );
  }

  @Get('my-orders')
  @Auth()
  async listMyOrders(
    @Req() req: AuthenticatedRequest,
    @Query() query: ListUserOrdersQueryDto,
  ) {
    return this.ordersService.listMyOrders(req.user, query);
  }

  @Get('shop')
  @Auth()
  async listShopOrders(
    @Req() req: AuthenticatedRequest,
    @Query() query: ListUserOrdersQueryDto,
  ) {
    return this.ordersService.listShopOrders(req.user.id, query);
  }

  @Get(':id')
  @Auth()
  async getOrder(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.ordersService.getOrder(req.user, id);
  }

  @Put(':id/status')
  @Auth()
  async updateStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateOrderStatus(req.user, id, body);
  }
}
