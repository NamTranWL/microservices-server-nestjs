import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import type { ClientGrpc } from '@nestjs/microservices';
import type { Model } from 'mongoose';
import { lastValueFrom } from 'rxjs';

import type {
  CreateOrderRequest,
  ListUserOrdersRequest,
  ListUserOrdersResponse,
  Order as OrderMessage,
  OrderItem as OrderItemMessage,
  OrderStatus,
  PaymentMethod,
} from '@app/common/types/order.pb';
import type {
  Product,
  ProductsServiceClient,
} from '@app/common/types/product.pb';
import { Order, OrderDocument } from './schemas/order.schema';

@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);
  private productsService: ProductsServiceClient;

  constructor(
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @Inject('PRODUCTS_PACKAGE')
    private readonly productsClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.productsService =
      this.productsClient.getService<ProductsServiceClient>('ProductsService');
  }

  async createOrder(data: CreateOrderRequest): Promise<OrderMessage> {
    if (!data.items || data.items.length === 0) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Order must contain at least one item',
      });
    }

    // Fetch product details and validate stock
    const productResults = await Promise.all(
      data.items.map(async (item) => {
        let product: Product;
        try {
          product = await lastValueFrom(
            this.productsService.GetProduct({ id: item.productId }),
          );
        } catch (err) {
          this.logger.error('Failed to fetch product for order', String(err));
          throw new RpcException({
            code: status.NOT_FOUND,
            message: `Product ${item.productId} not found`,
          });
        }

        if (product.stock < item.quantity) {
          throw new RpcException({
            code: status.FAILED_PRECONDITION,
            message: `Insufficient stock for product ${product.name}`,
          });
        }

        return { item, product };
      }),
    );

    const orderItems = productResults.map(({ item, product }) => ({
      productId: product.id,
      productName: product.name,
      quantity: item.quantity,
      price: product.price,
    }));

    const totalAmount = orderItems.reduce(
      (sum, i) => sum + i.price * i.quantity,
      0,
    );

    const created = await this.orderModel.create({
      userId: data.userId,
      items: orderItems,
      totalAmount,
      status: 'PENDING' as OrderStatus,
      shippingAddress: data.shippingAddress,
      paymentMethod: data.paymentMethod as PaymentMethod,
    });

    return this.toOrderMessage(created);
  }

  async getOrder(id: string): Promise<OrderMessage> {
    const order = await this.orderModel.findById(id).exec();
    if (!order) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Order not found',
      });
    }
    return this.toOrderMessage(order);
  }

  async listUserOrders(
    query: ListUserOrdersRequest,
  ): Promise<ListUserOrdersResponse> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      this.orderModel
        .find({ userId: query.userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.orderModel.countDocuments({ userId: query.userId }).exec(),
    ]);

    return {
      orders: orders.map((o) => this.toOrderMessage(o)),
      total,
      page,
      limit,
    };
  }

  async updateOrderStatus(
    id: string,
    statusValue: OrderStatus,
  ): Promise<OrderMessage> {
    const order = await this.orderModel.findById(id).exec();
    if (!order) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Order not found',
      });
    }

    order.status = statusValue;
    await order.save();

    return this.toOrderMessage(order);
  }

  private toOrderItemMessage(item: any): OrderItemMessage {
    return {
      productId: item.productId?.toString?.() ?? item.productId,
      productName: item.productName,
      quantity: item.quantity,
      price: item.price,
    };
  }

  private toOrderMessage(order: OrderDocument): OrderMessage {
    return {
      id: (order as any)._id?.toString?.() ?? (order as any).id,
      userId: order.userId?.toString?.() ?? order.userId,
      items: (order.items || []).map((i) => this.toOrderItemMessage(i)),
      totalAmount: order.totalAmount,
      status: order.status,
      shippingAddress: order.shippingAddress,
      paymentMethod: order.paymentMethod,
      createdAt: (order as any).createdAt
        ? (order as any).createdAt.toISOString()
        : '',
      updatedAt: (order as any).updatedAt
        ? (order as any).updatedAt.toISOString()
        : '',
    };
  }
}


