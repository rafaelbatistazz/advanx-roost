// Run: cd server && npx tsx --test src/routes/pagamentos-br/pagamentos-br.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hmacSha256Hex, isStaleReactivation, laterPeriodEnd, plusOneMonth } from './comum.js';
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
  const single = { ...body, data: { ...body.data, subscription: undefined } };
  assert.equal(parseCakto(single, new Set(['6dRMZ6z'])).decision.action, 'ignore');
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
  const single = parseEduzz({ id: 'evt-3', event: 'myeduzz.invoice_paid', data: { contract: null, items: [{ productId: '1234' }] } }, new Set(['1234']));
  assert.equal(single.decision.action, 'ignore');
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
  assert.equal(oneOff.decision.action, 'ignore');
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
