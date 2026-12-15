// Run: cd server && npx tsx --test src/routes/pagamentos-br/pagamentos-br.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCESS_MONTHS, hmacSha256Hex, isStaleReactivation, laterPeriodEnd, oneTimePeriodEnd, plusOneMonth } from './comum.js';
import { mapCaktoEvent, parseCakto, verifyCakto } from './cakto.js';
import { mapEduzzContractStatus, parseEduzz, verifyEduzz } from './eduzz.js';
import { asaasConfigured, mapAsaasEvent, parseAsaas, verifyAsaas } from './asaas.js';

const SECRET = 's'.repeat(40);

test('Cakto: secret in the body must match CAKTO_WEBHOOK_SECRET', () => {
  assert.equal(verifyCakto({ secret: SECRET }, SECRET), true);
  assert.equal(verifyCakto({ secret: SECRET + 'x' }, SECRET), false);
  assert.equal(verifyCakto({}, SECRET), false);
  assert.equal(verifyCakto({ secret: '' }, ''), false); // no env = always rejected
});

test('Cakto: status map', () => {
  assert.equal(mapCaktoEvent('purchase_approved'), 'active');
  assert.equal(mapCaktoEvent('subscription_renewed'), 'active');
  assert.equal(mapCaktoEvent('subscription_canceled'), 'cancelled');
  assert.equal(mapCaktoEvent('refund'), 'refunded');
  assert.equal(mapCaktoEvent('chargeback'), 'chargeback');
  assert.equal(mapCaktoEvent('pix_gerado'), null);
});

test('Cakto: only subscriptions of allowed products', () => {
  const body = {
    secret: SECRET,
    event: 'purchase_approved',
    data: {
      id: 'order-1',
      customer: { email: 'Ana@Example.com' },
      product: { id: 'prod-uuid', short_id: '6dRMZ6z', type: 'subscription' },
      subscription: { id: 'sub-1', next_payment_date: '2025-04-08T14:43:39.724743-03:00' },
    },
  };
  const ok = parseCakto(body, new Set(['6dRMZ6z']));
  assert.equal(ok.eventId, 'purchase_approved:order-1');
  assert.deepEqual(ok.decision, {
    action: 'upsert', externalId: 'sub-1', status: 'active', email: 'ana@example.com',
    productId: '6dRMZ6z', periodEnd: '2025-04-08T17:43:39.724Z', fromCharge: true,
  });
  assert.equal(parseCakto(body, new Set(['outro'])).decision.action, 'ignore');
  assert.equal(parseCakto({ ...body, data: { ...body.data, subscription: undefined } }, new Set(['6dRMZ6z'])).decision.action, 'upsert'); // one-time, below
});

test('Cakto: one-time purchase = order id, paidAt + ACCESS_MONTHS; refund of the order ends it', () => {
  const order = (event: string) => ({
    secret: SECRET, event,
    data: {
      id: 'order-9', paidAt: '2026-01-31T11:39:57.113068-03:00', customer: { email: 'B@x.com' },
      product: { id: 'a1393494-f665-4dfb-a0e8-a230efa9dccd', type: 'unique' }, subscription: null,
    },
  });
  const allowed = new Set(['a1393494-f665-4dfb-a0e8-a230efa9dccd']);
  assert.deepEqual(parseCakto(order('purchase_approved'), allowed).decision, {
    action: 'upsert', externalId: 'order-9', status: 'active', email: 'b@x.com',
    productId: 'a1393494-f665-4dfb-a0e8-a230efa9dccd', periodEnd: '2026-07-31T14:39:57.113Z', fromCharge: true, oneTime: true,
  });
  const refund = parseCakto(order('refund'), allowed).decision;
  assert.equal(refund.action === 'upsert' && `${refund.externalId}:${refund.status}:${refund.periodEnd}`, 'order-9:refunded:null');
  const chargeback = parseCakto(order('chargeback'), allowed).decision;
  assert.equal(chargeback.action === 'upsert' && chargeback.status, 'chargeback');
  assert.equal(parseCakto(order('subscription_canceled'), allowed).decision.action, 'ignore');
  assert.equal(parseCakto(order('purchase_approved'), new Set(['outro'])).decision.action, 'ignore');
});

test('Cakto: event without data.id gets a body hash, not a shared "sem-id" key', () => {
  const a = parseCakto({ secret: SECRET, event: 'refund', data: { subscription: { id: 'sub-1' } } }, new Set());
  const b = parseCakto({ secret: SECRET, event: 'refund', data: { subscription: { id: 'sub-2' } } }, new Set());
  const a2 = parseCakto({ secret: 'other', event: 'refund', data: { subscription: { id: 'sub-1' } } }, new Set());
  assert.match(a.eventId, /^refund:hash-[0-9a-f]{64}$/);
  assert.notEqual(a.eventId, b.eventId);
  assert.equal(a.eventId, a2.eventId); // same notification resent = same key; secret not part of it
});

test('Eduzz: x-signature is hmac-sha256 of the raw body', () => {
  const raw = Buffer.from('{"id":"e1","event":"myeduzz.invoice_paid"}');
  const sig = hmacSha256Hex(SECRET, raw);
  assert.equal(verifyEduzz(raw, sig, SECRET), true);
  assert.equal(verifyEduzz(raw, sig.toUpperCase(), SECRET), true);
  assert.equal(verifyEduzz(raw, Buffer.from(sig, 'hex').toString('base64'), SECRET), true);
  assert.equal(verifyEduzz(Buffer.from('{"id":"e2"}'), sig, SECRET), false);
  assert.equal(verifyEduzz(raw, undefined, SECRET), false);
  assert.equal(verifyEduzz(raw, sig, ''), false);
});

test('Eduzz: contract status map', () => {
  assert.equal(mapEduzzContractStatus('upToDate'), 'active');
  assert.equal(mapEduzzContractStatus('trial'), 'active');
  assert.equal(mapEduzzContractStatus('late'), 'past_due');
  assert.equal(mapEduzzContractStatus('defaulter'), 'past_due');
  assert.equal(mapEduzzContractStatus('canceled'), 'cancelled');
  assert.equal(mapEduzzContractStatus('suspended'), 'cancelled');
  assert.equal(mapEduzzContractStatus('finished'), 'expired');
  assert.equal(mapEduzzContractStatus('awaitingPayment'), 'pending');
});

test('Eduzz: contract and invoice events', () => {
  const contract = parseEduzz({
    id: 'evt-1', event: 'myeduzz.contract_updated',
    data: {
      contract: { id: '3456', status: 'upToDate', recurrence: { nextDue: '2024-02-15T15:00:00.000Z' } },
      customer: { email: 'x@y.com' },
      products: [{ id: '1234', plan: { id: null, name: null } }],
    },
  }, new Set(['1234']));
  assert.equal(contract.eventId, 'evt-1');
  assert.deepEqual(contract.decision, {
    action: 'upsert', externalId: '3456', status: 'active', email: 'x@y.com', productId: '1234', periodEnd: '2024-02-15T15:00:00.000Z',
  });
  const refund = parseEduzz({
    id: 'evt-2', event: 'myeduzz.invoice_refunded',
    data: { contract: { id: '3456' }, buyer: { email: 'x@y.com' }, items: [{ productId: '1234' }] },
  }, new Set(['1234']));
  assert.equal(refund.decision.action === 'upsert' && refund.decision.status, 'refunded');
  const paid = parseEduzz({
    id: 'evt-4', event: 'myeduzz.invoice_paid',
    data: { contract: { id: '3456' }, dueDate: '2025-01-31T10:00:00.000Z', buyer: { email: 'x@y.com' }, items: [{ productId: '1234' }] },
  }, new Set(['1234']));
  assert.deepEqual(paid.decision, {
    action: 'upsert', externalId: '3456', status: 'active', email: 'x@y.com', productId: '1234',
    periodEnd: '2025-02-28T10:00:00.000Z', fromCharge: true,
  });
  const noId = parseEduzz({ id: 'evt-3', event: 'myeduzz.invoice_paid', data: { contract: null, items: [{ productId: '1234' }] } }, new Set(['1234']));
  assert.equal(noId.decision.action, 'ignore');
});

test('Eduzz: single sale (no contract) = invoice id, paidAt + ACCESS_MONTHS; refund ends it', () => {
  const invoice = (event: string) => ({
    id: `evt-${event}`, event,
    data: { id: '777', contract: null, paidAt: '2026-08-31T10:00:00.000Z', buyer: { email: 'c@x.com' }, items: [{ productId: '1234' }] },
  });
  assert.deepEqual(parseEduzz(invoice('myeduzz.invoice_paid'), new Set(['1234'])).decision, {
    action: 'upsert', externalId: 'invoice-777', status: 'active', email: 'c@x.com', productId: '1234',
    periodEnd: '2027-02-28T10:00:00.000Z', fromCharge: true, oneTime: true,
  });
  const refund = parseEduzz(invoice('myeduzz.invoice_refunded'), new Set(['1234'])).decision;
  assert.equal(refund.action === 'upsert' && `${refund.externalId}:${refund.status}`, 'invoice-777:refunded');
  assert.equal(parseEduzz(invoice('myeduzz.invoice_paid'), new Set(['outro'])).decision.action, 'ignore');
});

test('Asaas: asaas-access-token header must match ASAAS_WEBHOOK_TOKEN', () => {
  assert.equal(verifyAsaas(SECRET, SECRET), true);
  assert.equal(verifyAsaas('wrong', SECRET), false);
  assert.equal(verifyAsaas(undefined, SECRET), false);
  assert.equal(verifyAsaas(SECRET, ''), false);
  process.env.ASAAS_WEBHOOK_TOKEN = 'short';
  process.env.ASAAS_PAYMENT_LINK_IDS = 'link-1';
  assert.equal(asaasConfigured(), false); // Asaas requires 32+ chars
  process.env.ASAAS_WEBHOOK_TOKEN = SECRET;
  assert.equal(asaasConfigured(), true);
});

test('Asaas: status map', () => {
  assert.equal(mapAsaasEvent('PAYMENT_CONFIRMED'), 'active');
  assert.equal(mapAsaasEvent('PAYMENT_RECEIVED'), 'active');
  assert.equal(mapAsaasEvent('PAYMENT_OVERDUE'), 'past_due');
  assert.equal(mapAsaasEvent('PAYMENT_REFUNDED'), 'refunded');
  assert.equal(mapAsaasEvent('PAYMENT_CHARGEBACK_REQUESTED'), 'chargeback');
  assert.equal(mapAsaasEvent('SUBSCRIPTION_DELETED'), 'cancelled');
  assert.equal(mapAsaasEvent('SUBSCRIPTION_CREATED'), null);
  assert.equal(mapAsaasEvent('PAYMENT_CREATED'), undefined);
});

test('Asaas: charge -> subscription, filtered by payment link', () => {
  const evt = (paymentLink: string | null) => ({
    id: 'evt_1', event: 'PAYMENT_RECEIVED',
    payment: { id: 'pay_1', customer: 'cus_1', subscription: 'sub_1', paymentLink, dueDate: '2025-03-10' },
  });
  const ours = parseAsaas(evt('link-1'), new Set(['link-1']));
  assert.deepEqual(ours.decision, {
    action: 'upsert', externalId: 'sub_1', status: 'active', email: null, customerId: 'cus_1',
    productId: 'link-1', periodEnd: '2025-04-10T00:00:00.000Z', fromCharge: true, requireExisting: false,
  });
  const cancel = parseAsaas({ id: 'evt_3', event: 'SUBSCRIPTION_DELETED', subscription: { id: 'sub_1', paymentLink: 'link-1' } }, new Set(['link-1']));
  assert.equal(cancel.decision.action === 'upsert' && cancel.decision.fromCharge, false);
  assert.equal(cancel.decision.action === 'upsert' && cancel.decision.periodEnd, null);
  const other = parseAsaas(evt(null), new Set(['link-1']));
  assert.equal(other.decision.action === 'upsert' && other.decision.requireExisting, true);
  const oneOff = parseAsaas({ id: 'evt_2', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_2' } }, new Set(['link-1']));
  assert.equal(oneOff.decision.action, 'ignore'); // one-off charge outside our payment link
});

test('Asaas: one-time charge from the DETACHED link = charge id, payment date + ACCESS_MONTHS; refund ends it', () => {
  const links = new Set(['jh7rqfw2rtlrnm4c']);
  const evt = (event: string, extra: Record<string, unknown> = {}) => ({
    id: `evt_${event}`, event, dateCreated: '2026-03-02 10:00:00',
    payment: { id: 'pay_9', customer: 'cus_9', subscription: null, paymentLink: 'jh7rqfw2rtlrnm4c', dueDate: '2026-03-05', confirmedDate: '2026-03-01', ...extra },
  });
  assert.deepEqual(parseAsaas(evt('PAYMENT_CONFIRMED'), links).decision, {
    action: 'upsert', externalId: 'pay_9', status: 'active', email: null, customerId: 'cus_9', productId: 'jh7rqfw2rtlrnm4c',
    periodEnd: '2026-09-01T00:00:00.000Z', fromCharge: true, oneTime: true, requireExisting: false,
  });
  const received = parseAsaas(evt('PAYMENT_RECEIVED', { paymentDate: '2026-04-02' }), links).decision;
  assert.equal(received.action === 'upsert' && received.periodEnd, '2026-09-01T00:00:00.000Z'); // confirmedDate first: same end
  const installment = parseAsaas(evt('PAYMENT_CONFIRMED', { installment: 'ins_1' }), links).decision;
  assert.equal(installment.action === 'upsert' && installment.externalId, 'ins_1'); // 12x card = one purchase
  const refund = parseAsaas(evt('PAYMENT_REFUNDED'), links).decision;
  assert.equal(refund.action === 'upsert' && `${refund.externalId}:${refund.status}:${refund.periodEnd}`, 'pay_9:refunded:null');
  const chargeback = parseAsaas(evt('PAYMENT_CHARGEBACK_REQUESTED'), links).decision;
  assert.equal(chargeback.action === 'upsert' && chargeback.status, 'chargeback');
});

test('One-time period end is never null (null = access forever)', () => {
  assert.equal(ACCESS_MONTHS, 6);
  assert.equal(oneTimePeriodEnd(null, 'x', '2026-01-10T00:00:00Z'), '2026-07-10T00:00:00.000Z');
  const fallback = new Date(oneTimePeriodEnd(null)).getTime() - Date.now();
  assert.ok(fallback > 180 * 864e5 && fallback < 185 * 864e5);
});

test('Late paid charge never revives an ended subscription', () => {
  const charge = { status: 'active' as const, fromCharge: true };
  for (const ended of ['cancelled', 'refunded', 'chargeback']) assert.equal(isStaleReactivation(ended, charge), true);
  assert.equal(isStaleReactivation('past_due', charge), false); // overdue paid late = active again
  assert.equal(isStaleReactivation(undefined, charge), false); // first event
  assert.equal(isStaleReactivation('cancelled', { status: 'active', fromCharge: false }), false); // contract status wins
  assert.equal(isStaleReactivation('cancelled', { status: 'refunded', fromCharge: true }), false);
});

test('Period end: due date + 1 month, never moved back', () => {
  assert.equal(plusOneMonth('2025-03-10'), '2025-04-10T00:00:00.000Z');
  assert.equal(plusOneMonth('2024-01-31T12:00:00Z'), '2024-02-29T12:00:00.000Z');
  assert.equal(plusOneMonth(null), null);
  assert.equal(laterPeriodEnd(null, '2025-04-10T00:00:00.000Z'), '2025-04-10T00:00:00.000Z');
  assert.equal(laterPeriodEnd('2025-05-10T00:00:00+00:00', '2025-04-10T00:00:00.000Z'), null);
  assert.equal(laterPeriodEnd('2025-03-10T00:00:00+00:00', '2025-04-10T00:00:00.000Z'), '2025-04-10T00:00:00.000Z');
  assert.equal(laterPeriodEnd('2025-03-10T00:00:00+00:00', null), null);
});
