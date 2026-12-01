import { OrderStatus } from '@app/common/types/order.pb';
import {
  ORDER_TRANSITIONS,
  SHOP_OWNER_TRANSITIONS,
  canShopOwnerTransition,
  canTransition,
  isOrderStatus,
  isTerminal,
} from './order-state-machine';

const S = OrderStatus;
const ALL = Object.values(OrderStatus).filter(
  (s) => s !== S.ORDER_STATUS_UNSPECIFIED,
);

/** Every edge the plan allows, written out independently of the table. */
const EXPECTED_EDGES: [OrderStatus, OrderStatus][] = [
  [S.PENDING, S.STOCK_RESERVED],
  [S.STOCK_RESERVED, S.AWAITING_PAYMENT],
  [S.AWAITING_PAYMENT, S.PAID],
  [S.PAID, S.CONFIRMED],
  [S.CONFIRMED, S.PROCESSING],
  [S.PROCESSING, S.SHIPPED],
  [S.SHIPPED, S.DELIVERED],
  [S.PENDING, S.CANCELLED],
  [S.STOCK_RESERVED, S.CANCELLED],
  [S.AWAITING_PAYMENT, S.CANCELLED],
];

describe('order state machine', () => {
  it('covers every status', () => {
    expect(Object.keys(ORDER_TRANSITIONS).sort()).toEqual(
      Object.values(OrderStatus).sort(),
    );
  });

  it.each(EXPECTED_EDGES)('allows %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it('allows nothing else (checks every pair)', () => {
    const allowed = new Set(EXPECTED_EDGES.map(([f, t]) => `${f}>${t}`));
    for (const from of ALL) {
      for (const to of ALL) {
        expect([from, to, canTransition(from, to)]).toEqual([
          from,
          to,
          allowed.has(`${from}>${to}`),
        ]);
      }
    }
  });

  it.each([
    [S.PAID, S.CANCELLED],
    [S.CONFIRMED, S.CANCELLED],
    [S.DELIVERED, S.PENDING],
    [S.CANCELLED, S.PAID],
    [S.PENDING, S.PAID],
    [S.AWAITING_PAYMENT, S.CONFIRMED],
    [S.PAID, S.PAID],
  ])('rejects %s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it('treats DELIVERED and CANCELLED as terminal', () => {
    expect(ALL.filter(isTerminal).sort()).toEqual(
      [S.CANCELLED, S.DELIVERED].sort(),
    );
  });

  describe('shop owner', () => {
    it('may only perform fulfillment steps', () => {
      expect([...SHOP_OWNER_TRANSITIONS]).toEqual([
        [S.PAID, S.CONFIRMED],
        [S.CONFIRMED, S.PROCESSING],
        [S.PROCESSING, S.SHIPPED],
        [S.SHIPPED, S.DELIVERED],
      ]);
    });

    it('every shop owner step is also a valid transition', () => {
      for (const [from, to] of SHOP_OWNER_TRANSITIONS) {
        expect(canTransition(from, to)).toBe(true);
      }
    });

    it.each([
      [S.AWAITING_PAYMENT, S.PAID], // payment is confirmed by the gateway only
      [S.PENDING, S.CANCELLED], // cancellation is driven by the saga
      [S.PAID, S.SHIPPED], // cannot skip steps
      [S.DELIVERED, S.SHIPPED],
    ])('cannot move %s → %s', (from, to) => {
      expect(canShopOwnerTransition(from, to)).toBe(false);
    });
  });

  it('recognises valid status strings only', () => {
    expect(isOrderStatus('PAID')).toBe(true);
    expect(isOrderStatus('NOT_PAID')).toBe(false);
    expect(isOrderStatus('ORDER_STATUS_UNSPECIFIED')).toBe(false);
    expect(isOrderStatus(3)).toBe(false);
  });
});
