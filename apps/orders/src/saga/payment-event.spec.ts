import { PaymentEventType, parsePaymentEvent } from './payment-event';

const valid = {
  eventId: '6854690d-1edd-4069-a8c7-a06e2ddf8c5a',
  type: 'PaymentSucceeded',
  orderId: '65f1a2b3c4d5e6f708192a3b',
  amount: 250000,
  status: 'SUCCEEDED',
};

describe('parsePaymentEvent', () => {
  it('parses a payment service event', () => {
    expect(parsePaymentEvent(JSON.stringify(valid))).toEqual({
      eventId: valid.eventId,
      type: PaymentEventType.PaymentSucceeded,
      orderId: valid.orderId,
      amount: 250000,
    });
  });

  it.each([
    ['not JSON', '{'],
    ['an array', '[]'],
    ['a bad eventId', JSON.stringify({ ...valid, eventId: 'x' })],
    ['an unknown type', JSON.stringify({ ...valid, type: 'Other' })],
    ['an empty orderId', JSON.stringify({ ...valid, orderId: '' })],
    [
      'an orderId that is not an ObjectId',
      JSON.stringify({ ...valid, orderId: 'smoke1796096382' }),
    ],
    ['a fractional amount', JSON.stringify({ ...valid, amount: 1.5 })],
  ])('rejects %s', (_label, raw) => {
    expect(parsePaymentEvent(raw)).toBeNull();
  });
});
