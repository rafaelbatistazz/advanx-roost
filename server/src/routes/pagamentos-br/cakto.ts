// Advanx T197 etapa 5: Cakto webhook (docs: https://cakto-dece4a15.mintlify.app/webhooks/visao-geral).
// Body: { secret, event, data }. The secret configured on the Cakto webhook comes in the body.
// Cakto treats any response as delivered (no retry): failures stay in external_webhook_logs.
import { csvSet, normalizeEmail, isoDate, obj, oneTimePeriodEnd, safeEqual, sha256Hex, str, type Decision, type ExternalStatus, type ParsedEvent } from './comum.js';

export function caktoConfigured(): boolean {
  return Boolean(process.env.CAKTO_WEBHOOK_SECRET) && csvSet(process.env.CAKTO_PRODUCT_IDS).size > 0;
}

export function verifyCakto(body: unknown, secret = process.env.CAKTO_WEBHOOK_SECRET || ''): boolean {
  const got = str(obj(body).secret);
  return Boolean(secret && got && safeEqual(got, secret));
}

// atalho: purchase_refused (renewal retries) is not mapped; Cakto sends subscription_canceled
// after max_retries. Cakto has no "overdue" event in the docs; revisit if one appears.
export function mapCaktoEvent(event: string): ExternalStatus | null {
  switch (event) {
    case 'purchase_approved':
    case 'subscription_renewed':
      return 'active';
    case 'subscription_canceled':
      return 'cancelled';
    case 'refund':
      return 'refunded';
    case 'chargeback':
      return 'chargeback';
    default:
      return null;
  }
}

export function parseCakto(body: unknown, allowedProducts = csvSet(process.env.CAKTO_PRODUCT_IDS)): ParsedEvent {
  const root = obj(body);
  const data = obj(root.data);
  const eventType = str(root.event) || 'unknown';
  // No event id in the Cakto payload: event + order id (data.id) is unique per notification.
  // Without data.id, a hash of the body (secret already removed) keeps distinct events apart.
  const { secret: _secret, ...rest } = root;
  const eventId = `${eventType}:${str(data.id) || `hash-${sha256Hex(JSON.stringify(rest))}`}`;
  const decide = (decision: Decision): ParsedEvent => ({ eventId, eventType, decision });

  const status = mapCaktoEvent(eventType);
  if (!status) return decide({ action: 'ignore', reason: `event ${eventType} not handled` });

  const product = obj(data.product);
  const productId = [str(product.id), str(product.short_id)].find((id) => id && allowedProducts.has(id)) || null;
  if (!productId) return decide({ action: 'ignore', reason: 'product not in CAKTO_PRODUCT_IDS' });

  const subscription = obj(data.subscription);
  const externalId = str(subscription.id);
  if (!externalId) {
    // One-time purchase (product type "unique"): the order itself grants ACCESS_MONTHS from paidAt.
    // Refund/chargeback of the same order (same data.id) end it.
    const orderId = str(data.id);
    if (!orderId || eventType.startsWith('subscription_')) return decide({ action: 'ignore', reason: 'order without id or subscription' });
    return decide({
      action: 'upsert',
      externalId: orderId,
      status,
      email: normalizeEmail(obj(data.customer).email),
      productId,
      periodEnd: status === 'active' ? oneTimePeriodEnd(data.paidAt, data.createdAt) : null,
      fromCharge: true,
      oneTime: true,
    });
  }

  return decide({
    action: 'upsert',
    externalId,
    status,
    email: normalizeEmail(obj(data.customer).email),
    productId,
    periodEnd: status === 'active' ? isoDate(subscription.next_payment_date) : null,
    fromCharge: true, // order events: purchase_approved/subscription_renewed are per charge
  });
}
