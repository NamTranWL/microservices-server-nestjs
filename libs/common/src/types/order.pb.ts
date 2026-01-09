import type { Observable } from 'rxjs';

export const ORDERS_SERVICE_NAME = 'OrdersService';
export const ORDERS_PACKAGE = 'orders';

export enum OrderStatus {
  ORDER_STATUS_UNSPECIFIED = 'ORDER_STATUS_UNSPECIFIED',
  NOT_PAID = 'NOT_PAID',
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  PROCESSING = 'PROCESSING',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentMethod {
  PAYMENT_METHOD_UNSPECIFIED = 'PAYMENT_METHOD_UNSPECIFIED',
  CASH = 'CASH',
  CRYPTO = 'CRYPTO',
}

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  originalPrice: number;
  discount: number;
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
  totalAmount: number;
  status: OrderStatus;
  shippingAddress: ShippingAddress;
  paymentMethod: PaymentMethod;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrderItem {
  productId: string;
  quantity: number;
}

export interface CreateOrderRequest {
  userId: string;
  items: CreateOrderItem[];
  paymentMethod: PaymentMethod;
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


