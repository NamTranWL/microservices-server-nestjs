import { Body, Controller, Get, Param, Post, Query, Req, Put } from '@nestjs/common';

import { Auth } from '../auth/auth.decorator';
import type { AuthenticatedUser } from '../auth/jwt.strategy';
import { OrdersGatewayService } from './orders.service';
import {
  CreateOrderDto,
  ListUserOrdersQueryDto,
  UpdateOrderStatusDto,
} from './orders.dto';
import { UserRole } from '@app/common/enums/user-role.enum';

interface RequestWithUser extends Request {
  user: AuthenticatedUser;
}

@Controller('orders')
export class OrdersHttpController {
  constructor(private readonly ordersService: OrdersGatewayService) {}

  @Post()
  @Auth()
  async create(
    @Req() req: RequestWithUser,
    @Body() body: CreateOrderDto,
  ) {
    return this.ordersService.createOrder(req.user, body);
  }

  @Get('my-orders')
  @Auth()
  async listMyOrders(
    @Req() req: RequestWithUser,
    @Query() query: ListUserOrdersQueryDto,
  ) {
    return this.ordersService.listMyOrders(req.user, query);
  }

  @Get('shop')
  @Auth()
  async listShopOrders(
    @Req() req: RequestWithUser,
    @Query() query: ListUserOrdersQueryDto,
  ) {
    return this.ordersService.listShopOrders(req.user.id, query);
  }

  @Get(':id')
  @Auth()
  async getOrder(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
  ) {
    return this.ordersService.getOrder(req.user, id);
  }

  @Put(':id/status')
  @Auth()
  async updateStatus(
    @Req() req: RequestWithUser,
    @Param('id') id: string,
    @Body() body: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateOrderStatus(req.user, id, body);
  }
}


