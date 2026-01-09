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
  ListShopOrdersRequest,
  Order as OrderMessage,
  OrderItem as OrderItemMessage,
  OrderStatus,
  PaymentMethod,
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
import { USERS_SERVICE_NAME } from '@app/common/types/user.pb';
import { Order, OrderDocument } from './schemas/order.schema';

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
    const shopOwnerIds = productResults.map(({ product }) => product.shopOwnerId);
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
      // Calculate price after discount: price * (1 - discount/100)
      const discountedPrice = originalPrice * (1 - discount / 100);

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

    // Create order first
    const created = await this.orderModel.create({
      userId: data.userId,
      shopOwnerId: shopOwnerId,
      items: orderItems,
      totalAmount,
      status: 'PENDING' as OrderStatus,
      shippingAddress,
      paymentMethod: data.paymentMethod as PaymentMethod,
    });

    // Decrease stock for all products in the order
    // Track which products have been successfully decreased for rollback
    const decreasedProducts: Array<{ productId: string; quantity: number }> = [];

    try {
      // Process stock decrease sequentially to track progress
      for (const { item } of productResults) {
        try {
          await lastValueFrom(
            this.productsService.DecreaseProductStock({
              productId: item.productId,
              quantity: item.quantity,
            }),
          );
          // Track successful decrease
          decreasedProducts.push({
            productId: item.productId,
            quantity: item.quantity,
          });
        } catch (err) {
          // If any product fails, rollback all previously decreased stocks
          this.logger.error(
            `Failed to decrease stock for product ${item.productId}, rolling back`,
            String(err),
          );

          // Rollback all previously decreased stocks
          await Promise.allSettled(
            decreasedProducts.map((decreased) =>
              lastValueFrom(
                this.productsService.IncreaseProductStock({
                  productId: decreased.productId,
                  quantity: decreased.quantity,
                }),
              ).catch((rollbackErr) => {
                this.logger.error(
                  `Failed to rollback stock for product ${decreased.productId}`,
                  String(rollbackErr),
                );
              }),
            ),
          );

          // Delete the order
          await this.orderModel.findByIdAndDelete(created._id).exec();

          throw new RpcException({
            code: status.INTERNAL,
            message: `Failed to process order: ${err instanceof Error ? err.message : 'Unknown error'}`,
          });
        }
      }
    } catch (err) {
      // If it's already an RpcException, rethrow it
      if (err instanceof RpcException) {
        throw err;
      }

      // Unexpected error - rollback and cleanup
      this.logger.error('Unexpected error during stock decrease', String(err));

      // Rollback all decreased stocks
      await Promise.allSettled(
        decreasedProducts.map((decreased) =>
          lastValueFrom(
            this.productsService.IncreaseProductStock({
              productId: decreased.productId,
              quantity: decreased.quantity,
            }),
          ).catch((rollbackErr) => {
            this.logger.error(
              `Failed to rollback stock for product ${decreased.productId}`,
              String(rollbackErr),
            );
          }),
        ),
      );

      // Delete the order
      await this.orderModel.findByIdAndDelete(created._id).exec();

      throw new RpcException({
        code: status.INTERNAL,
        message: 'Failed to process order. Please try again.',
      });
    }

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
    statusValue: OrderStatus,
    shopOwnerId: string,
  ): Promise<OrderMessage> {
    const order = await this.orderModel.findById(id).exec();
    if (!order) {
      throw new RpcException({
        code: status.NOT_FOUND,
        message: 'Order not found',
      });
    }

    // Validate shop owner
    const orderShopOwnerId = order.shopOwnerId?.toString?.() ?? order.shopOwnerId;
    if (orderShopOwnerId !== shopOwnerId) {
      throw new RpcException({
        code: status.PERMISSION_DENIED,
        message: 'Only the shop owner can update order status',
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
      originalPrice: item.originalPrice ?? item.price, // Fallback for backward compatibility
      discount: item.discount ?? 0,
      price: item.price,
    };
  }

  private toShippingAddressMessage(
    address: any,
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
      id: (order as any)._id?.toString?.() ?? (order as any).id,
      userId: order.userId?.toString?.() ?? order.userId,
      shopOwnerId: order.shopOwnerId?.toString?.() ?? order.shopOwnerId,
      items: (order.items || []).map((i) => this.toOrderItemMessage(i)),
      totalAmount: order.totalAmount,
      status: order.status,
      shippingAddress: this.toShippingAddressMessage(order.shippingAddress),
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


