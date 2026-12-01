import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { RpcException } from '@nestjs/microservices';
import { status } from '@grpc/grpc-js';
import type { ClientGrpc } from '@nestjs/microservices';
import type { FilterQuery, Model, Types } from 'mongoose';
import { lastValueFrom } from 'rxjs';

import type {
  CreateOrderRequest,
  ListUserOrdersRequest,
  ListUserOrdersResponse,
  ListShopOrdersRequest,
  Order as OrderMessage,
  OrderItem as OrderItemMessage,
  ShippingAddress as ShippingAddressMessage,
} from '@app/common/types/order.pb';
import type {
  Product,
  ProductsServiceClient,
} from '@app/common/types/product.pb';
import type {
  UsersServiceGrpc,
  User,
  Address,
  GetProfileRequest,
  GetAddressByIdRequest,
} from '@app/common/types/user.pb';
import { OrderStatus } from '@app/common/types/order.pb';
import { USERS_SERVICE_NAME } from '@app/common/types/user.pb';
import { applyDiscount } from '@app/common/money';
import { isDuplicateKeyError } from '@app/common/mongo-errors';
import {
  canShopOwnerTransition,
  canTransition,
  isOrderStatus,
} from './order-state-machine';
import {
  MAX_IDEMPOTENCY_KEY_LENGTH,
  hashCreateOrderRequest,
} from './create-order-hash';
import {
  Order,
  OrderDocument,
  OrderItem,
  ShippingAddress,
} from './schemas/order.schema';

@Injectable()
export class OrdersService implements OnModuleInit {
  private readonly logger = new Logger(OrdersService.name);
  private productsService: ProductsServiceClient;
  private usersService: UsersServiceGrpc;

  constructor(
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @Inject('PRODUCTS_PACKAGE')
    private readonly productsClient: ClientGrpc,
    @Inject('USERS_PACKAGE')
    private readonly usersClient: ClientGrpc,
  ) {}

  onModuleInit() {
    this.productsService =
      this.productsClient.getService<ProductsServiceClient>('ProductsService');
    this.usersService =
      this.usersClient.getService<UsersServiceGrpc>(USERS_SERVICE_NAME);
  }

  async createOrder(data: CreateOrderRequest): Promise<OrderMessage> {
    if (!data.items || data.items.length === 0) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Order must contain at least one item',
      });
    }

    const idempotencyKey = data.idempotencyKey?.trim();
    if (!idempotencyKey || idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: `idempotencyKey is required (1-${MAX_IDEMPOTENCY_KEY_LENGTH} characters)`,
      });
    }
    const requestHash = hashCreateOrderRequest(data);

    // Fast path: this key was already used, return the same order.
    const existing = await this.findByIdempotencyKey(
      data.userId,
      idempotencyKey,
    );
    if (existing) {
      return this.replay(existing, requestHash);
    }

    // Get user profile to check defaultAddressId
    let user: User;
    try {
      user = await lastValueFrom(
        this.usersService.GetProfile({ id: data.userId } as GetProfileRequest),
      );
    } catch (err) {
      this.logger.error('Failed to fetch user profile', String(err));
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'User not found',
      });
    }

    // Validate user has defaultAddressId
    if (!user.defaultAddressId) {
      throw new RpcException({
        code: status.FAILED_PRECONDITION,
        message: 'User must have a default address to create an order',
      });
    }

    // Get default address
    let address: Address;
    try {
      address = await lastValueFrom(
        this.usersService.GetAddressById({
          id: user.defaultAddressId,
          userId: data.userId,
        } as GetAddressByIdRequest),
      );
    } catch (err) {
      this.logger.error('Failed to fetch default address', String(err));
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Default address not found',
      });
    }

    // Copy address to shipping address (snapshot at order time)
    const shippingAddress = {
      name: address.name,
      phone: address.phone,
      city: address.city,
      district: address.district,
      ward: address.ward,
      street: address.street,
      type: address.type,
    };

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

    // Validate all products are from the same shop
    const shopOwnerIds = productResults.map(
      ({ product }) => product.shopOwnerId,
    );
    const uniqueShopOwnerIds = [...new Set(shopOwnerIds)];

    if (uniqueShopOwnerIds.length > 1) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'All products in an order must be from the same shop',
      });
    }

    const shopOwnerId = uniqueShopOwnerIds[0];
    if (!shopOwnerId) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'Invalid shop owner ID',
      });
    }

    const orderItems = productResults.map(({ item, product }) => {
      const originalPrice = product.price;
      const discount = product.discount || 0;
      const discountedPrice = applyDiscount(originalPrice, discount);

      return {
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        originalPrice,
        discount,
        price: discountedPrice,
      };
    });

    const totalAmount = orderItems.reduce(
      (sum, i) => sum + i.price * i.quantity,
      0,
    );

    let created: OrderDocument;
    try {
      created = await this.orderModel.create({
        userId: data.userId,
        shopOwnerId: shopOwnerId,
        items: orderItems,
        totalAmount,
        status: OrderStatus.PENDING,
        shippingAddress,
        paymentMethod: data.paymentMethod,
        idempotencyKey,
        requestHash,
      });
    } catch (err) {
      // A concurrent request with the same key won the race: return its order.
      // Stock is only touched after this insert, so the loser changed nothing.
      if (isDuplicateKeyError(err)) {
        const winner = await this.findByIdempotencyKey(
          data.userId,
          idempotencyKey,
        );
        if (winner) {
          return this.replay(winner, requestHash);
        }
      }
      throw err;
    }

    try {
      await this.decreaseStockOrCompensate(
        productResults.map(({ item }) => item),
      );
    } catch (err) {
      // Keep the order as CANCELLED (not deleted) so a retry with the same
      // key sees the same outcome instead of placing a new order.
      await this.transition(
        created._id,
        OrderStatus.PENDING,
        OrderStatus.CANCELLED,
      );
      throw new RpcException({
        code: status.ABORTED,
        message: `Failed to reserve stock: ${err instanceof Error ? err.message : 'Unknown error'}`,
      });
    }

    const reserved = await this.transition(
      created._id,
      OrderStatus.PENDING,
      OrderStatus.STOCK_RESERVED,
    );
    return this.toOrderMessage(reserved ?? created);
  }

  /**
   * Decreases stock item by item. If one fails, restores the items already
   * decreased and rethrows. Replaced by ReserveStock in the payment saga.
   */
  private async decreaseStockOrCompensate(
    items: { productId: string; quantity: number }[],
  ): Promise<void> {
    const decreased: { productId: string; quantity: number }[] = [];
    try {
      for (const item of items) {
        await lastValueFrom(
          this.productsService.DecreaseProductStock({
            productId: item.productId,
            quantity: item.quantity,
          }),
        );
        decreased.push(item);
      }
    } catch (err) {
      this.logger.error('Stock decrease failed, rolling back', String(err));
      await Promise.allSettled(
        decreased.map((item) =>
          lastValueFrom(
            this.productsService.IncreaseProductStock({
              productId: item.productId,
              quantity: item.quantity,
            }),
          ).catch((rollbackErr) => {
            this.logger.error(
              `Failed to roll back stock for product ${item.productId}`,
              String(rollbackErr),
            );
          }),
        ),
      );
      throw err;
    }
  }

  private findByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<OrderDocument | null> {
    return this.orderModel.findOne({ userId, idempotencyKey }).exec();
  }

  private replay(order: OrderDocument, requestHash: string): OrderMessage {
    if (order.requestHash !== requestHash) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message:
          'Idempotency-Key was already used with a different request body',
      });
    }
    return this.toOrderMessage(order);
  }

  /**
   * Compare-and-set status change: succeeds only if the order is still in
   * `from`. Returns null when another writer changed it first.
   */
  private async transition(
    id: Types.ObjectId | string,
    from: OrderStatus,
    to: OrderStatus,
    extraFilter: FilterQuery<Order> = {},
  ): Promise<OrderDocument | null> {
    if (!canTransition(from, to)) {
      throw new Error(`Illegal order transition ${from} -> ${to}`);
    }
    return this.orderModel
      .findOneAndUpdate(
        { ...extraFilter, _id: id, status: from },
        { $set: { status: to } },
        { new: true },
      )
      .exec();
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

  async listShopOrders(
    query: ListShopOrdersRequest,
  ): Promise<ListUserOrdersResponse> {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      this.orderModel
        .find({ shopOwnerId: query.shopOwnerId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.orderModel.countDocuments({ shopOwnerId: query.shopOwnerId }).exec(),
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
    statusValue: string,
    shopOwnerId: string,
  ): Promise<OrderMessage> {
    if (!isOrderStatus(statusValue)) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: `Unknown order status: ${statusValue}`,
      });
    }

    const order = await this.orderModel.findById(id).exec();
    if (!order) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Order not found',
      });
    }

    if (String(order.shopOwnerId) !== shopOwnerId) {
      throw new RpcException({
        code: status.PERMISSION_DENIED,
        message: 'Only the shop owner can update order status',
      });
    }

    if (!canShopOwnerTransition(order.status, statusValue)) {
      throw new RpcException({
        code: status.FAILED_PRECONDITION,
        message: `Cannot change order status from ${order.status} to ${statusValue}`,
      });
    }

    const updated = await this.transition(
      order._id,
      order.status,
      statusValue,
      { shopOwnerId },
    );
    if (!updated) {
      throw new RpcException({
        code: status.ABORTED,
        message: 'Order status was changed concurrently, reload and retry',
      });
    }
    return this.toOrderMessage(updated);
  }

  private toOrderItemMessage(item: OrderItem): OrderItemMessage {
    return {
      productId: String(item.productId),
      productName: item.productName,
      quantity: item.quantity,
      originalPrice: item.originalPrice ?? item.price, // Fallback for backward compatibility
      discount: item.discount ?? 0,
      price: item.price,
    };
  }

  private toShippingAddressMessage(
    address: ShippingAddress,
  ): ShippingAddressMessage {
    return {
      name: address.name,
      phone: address.phone,
      city: address.city,
      district: address.district,
      ward: address.ward,
      street: address.street,
      type: address.type,
    };
  }

  private toOrderMessage(order: OrderDocument): OrderMessage {
    return {
      id: order._id.toString(),
      userId: String(order.userId),
      shopOwnerId: String(order.shopOwnerId),
      items: (order.items || []).map((i) => this.toOrderItemMessage(i)),
      totalAmount: order.totalAmount,
      status: order.status,
      shippingAddress: this.toShippingAddressMessage(order.shippingAddress),
      paymentMethod: order.paymentMethod,
      createdAt: order.createdAt ? order.createdAt.toISOString() : '',
      updatedAt: order.updatedAt ? order.updatedAt.toISOString() : '',
    };
  }
}
