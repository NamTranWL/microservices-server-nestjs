import { OrderStatus } from '@app/common/types/order.pb';

/**
 * Order lifecycle.
 *
 *   PENDING → STOCK_RESERVED → AWAITING_PAYMENT → PAID → CONFIRMED
 *           → PROCESSING → SHIPPED → DELIVERED
 *
 *   PENDING | STOCK_RESERVED | AWAITING_PAYMENT → CANCELLED
 *
 * The first three steps and CANCELLED are driven by the order saga (stock
 * reservation, payment result). Shop owners only move a paid order through
 * fulfillment. Every change is applied with compare-and-set on the current
 * status, so two writers can never both move the same order.
 */
export const ORDER_TRANSITIONS: Readonly<
  Record<OrderStatus, readonly OrderStatus[]>
> = {
  [OrderStatus.ORDER_STATUS_UNSPECIFIED]: [],
  [OrderStatus.PENDING]: [OrderStatus.STOCK_RESERVED, OrderStatus.CANCELLED],
  [OrderStatus.STOCK_RESERVED]: [
    OrderStatus.AWAITING_PAYMENT,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.AWAITING_PAYMENT]: [OrderStatus.PAID, OrderStatus.CANCELLED],
  [OrderStatus.PAID]: [OrderStatus.CONFIRMED],
  [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING],
  [OrderStatus.PROCESSING]: [OrderStatus.SHIPPED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.CANCELLED]: [],
};

/** Fulfillment steps a shop owner may perform: from → to. */
export const SHOP_OWNER_TRANSITIONS: ReadonlyMap<OrderStatus, OrderStatus> =
  new Map([
    [OrderStatus.PAID, OrderStatus.CONFIRMED],
    [OrderStatus.CONFIRMED, OrderStatus.PROCESSING],
    [OrderStatus.PROCESSING, OrderStatus.SHIPPED],
    [OrderStatus.SHIPPED, OrderStatus.DELIVERED],
  ]);

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canShopOwnerTransition(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return SHOP_OWNER_TRANSITIONS.get(from) === to;
}

export function isTerminal(status: OrderStatus): boolean {
  return ORDER_TRANSITIONS[status]?.length === 0;
}

const KNOWN_STATUSES: ReadonlySet<string> = new Set(
  Object.values(OrderStatus).filter(
    (s) => s !== OrderStatus.ORDER_STATUS_UNSPECIFIED,
  ),
);

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && KNOWN_STATUSES.has(value);
}
