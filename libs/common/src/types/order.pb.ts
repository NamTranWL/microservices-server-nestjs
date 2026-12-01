import type { Observable } from 'rxjs';

export const ORDERS_SERVICE_NAME = 'OrdersService';
export const ORDERS_PACKAGE = 'orders';

// Hand-maintained to match proto/orders.proto. Money fields are int64 VND in
// the proto and arrive as numbers thanks to GRPC_LOADER_OPTIONS.

/** Order lifecycle. Allowed transitions live in apps/orders/src/order-state-machine.ts. */
export enum OrderStatus {
  ORDER_STATUS_UNSPECIFIED = 'ORDER_STATUS_UNSPECIFIED',
  PENDING = 'PENDING',
  STOCK_RESERVED = 'STOCK_RESERVED',
  AWAITING_PAYMENT = 'AWAITING_PAYMENT',
  PAID = 'PAID',
  CONFIRMED = 'CONFIRMED',
  PROCESSING = 'PROCESSING',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentMethod {
  PAYMENT_METHOD_UNSPECIFIED = 'PAYMENT_METHOD_UNSPECIFIED',
  VNPAY = 'VNPAY',
}

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  /** VND */
  originalPrice: number;
  /** percent, 0-100 */
  discount: number;
  /** VND, after discount */
  price: number;
}

export interface ShippingAddress {
  name: string;
  phone: string;
  city: string;
  district: string;
  ward: string;
  street: string;
  type: string;
}

export interface Order {
  id: string;
  userId: string;
  shopOwnerId: string;
  items: OrderItem[];
  /** VND */
  totalAmount: number;
  status: OrderStatus;
  shippingAddress: ShippingAddress;
  paymentMethod: PaymentMethod;
  createdAt: string;
  updatedAt: string;
  /** Where to send the buyer to pay; empty until the order awaits payment. */
  paymentUrl: string;
  /** Epoch milliseconds; 0 if there is no payment yet. */
  paymentExpiresAt: number;
}

export interface CreateOrderItem {
  productId: string;
  quantity: number;
}

export interface CreateOrderRequest {
  userId: string;
  items: CreateOrderItem[];
  paymentMethod: PaymentMethod;
  /** Same (userId, idempotencyKey) always yields the same order. */
  idempotencyKey: string;
  /** The buyer's IP address, required by the payment gateway. */
  clientIp?: string;
}

export interface GetOrderRequest {
  id: string;
}

export interface ListUserOrdersRequest {
  userId: string;
  page: number;
  limit: number;
}

export interface ListUserOrdersResponse {
  orders: Order[];
  total: number;
  page: number;
  limit: number;
}

export interface UpdateOrderStatusRequest {
  id: string;
  status: OrderStatus;
  shopOwnerId: string;
}

export interface ListShopOrdersRequest {
  shopOwnerId: string;
  page: number;
  limit: number;
}

export interface OrdersServiceClient {
  CreateOrder(data: CreateOrderRequest): Observable<Order>;
  GetOrder(data: GetOrderRequest): Observable<Order>;
  ListUserOrders(data: ListUserOrdersRequest): Observable<ListUserOrdersResponse>;
  ListShopOrders(data: ListShopOrdersRequest): Observable<ListUserOrdersResponse>;
  UpdateOrderStatus(data: UpdateOrderStatusRequest): Observable<Order>;
}


