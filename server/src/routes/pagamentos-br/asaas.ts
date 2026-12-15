// Advanx T197 etapa 5: Asaas webhook (docs: https://docs.asaas.com/docs/receive-asaas-events-at-your-webhook-endpoint,
// payment-events, subscription-events). Body: { id, event, dateCreated, payment | subscription }.
// Auth: header asaas-access-token = authToken set on the Asaas webhook. Delivery is at-least-once;
// after 15 consecutive failures Asaas pauses this webhook's queue.
import { csvSet, obj, oneTimePeriodEnd, plusOneMonth, safeEqual, str, type Decision, type ExternalStatus, type ParsedEvent } from './comum.js';

export function asaasConfigured(): boolean {
  return (process.env.ASAAS_WEBHOOK_TOKEN || '').length >= 32 && csvSet(process.env.ASAAS_PAYMENT_LINK_IDS).size > 0;
}

export function verifyAsaas(token: string | undefined, expected = process.env.ASAAS_WEBHOOK_TOKEN || ''): boolean {
  return Boolean(expected && token && safeEqual(token, expected));
}

// atalho: PAYMENT_DELETED is not mapped (a pending charge can be removed without ending the
// subscription); the end comes from SUBSCRIPTION_INACTIVATED / SUBSCRIPTION_DELETED.
export function mapAsaasEvent(event: string): ExternalStatus | null | undefined {
  switch (event) {
    case 'PAYMENT_CONFIRMED':
    case 'PAYMENT_RECEIVED':
      return 'active';
    case 'PAYMENT_OVERDUE':
    case 'PAYMENT_RECEIVED_IN_CASH_UNDONE':
      return 'past_due';
    case 'PAYMENT_REFUNDED':
      return 'refunded';
    case 'PAYMENT_CHARGEBACK_REQUESTED':
    case 'PAYMENT_CHARGEBACK_DISPUTE':
      return 'chargeback';
    case 'SUBSCRIPTION_INACTIVATED':
    case 'SUBSCRIPTION_DELETED':
      return 'cancelled';
    case 'SUBSCRIPTION_CREATED':
    case 'SUBSCRIPTION_UPDATED':
      return null; // register/refresh only; status comes from the payments
    default:
      return undefined; // not handled
  }
}

export function parseAsaas(body: unknown, allowedLinks = csvSet(process.env.ASAAS_PAYMENT_LINK_IDS)): ParsedEvent {
  const root = obj(body);
  const eventType = str(root.event) || 'unknown';
  const eventId = str(root.id) || '';
  const decide = (decision: Decision): ParsedEvent => ({ eventId, eventType, decision });

  const status = mapAsaasEvent(eventType);
  if (status === undefined) return decide({ action: 'ignore', reason: `event ${eventType} not handled` });

  const isSubscriptionEvent = eventType.startsWith('SUBSCRIPTION_');
  const resource = obj(isSubscriptionEvent ? root.subscription : root.payment);
  // Asaas notifies per charge: a payment belongs to a subscription through payment.subscription.
  const externalId = isSubscriptionEvent ? str(resource.id) : str(resource.subscription);
  const link = str(resource.paymentLink);
  const productId = link && allowedLinks.has(link) ? link : null;
  if (!externalId) {
    // One-time charge from an allowed payment link (DETACHED): ACCESS_MONTHS from the payment date.
    // Card installments share payment.installment, so one purchase = one row; refund/chargeback of it ends access.
    const chargeId = !isSubscriptionEvent && productId ? str(resource.installment) || str(resource.id) : null;
    if (!chargeId) return decide({ action: 'ignore', reason: 'charge without subscription' });
    return decide({
      action: 'upsert',
      externalId: chargeId,
      status,
      email: null,
      customerId: str(resource.customer),
      productId,
      periodEnd: status === 'active' ? oneTimePeriodEnd(resource.confirmedDate, resource.paymentDate, resource.clientPaymentDate, root.dateCreated) : null,
      fromCharge: true,
      oneTime: true,
      requireExisting: false,
    });
  }

  return decide({
    action: 'upsert',
    externalId,
    status,
    email: null, // not in the payload: fetched from GET /v3/customers/{id}
    customerId: str(resource.customer),
    productId,
    // Asaas payments carry no period end: a paid charge covers dueDate + 1 cycle.
    periodEnd: !isSubscriptionEvent && status === 'active' ? plusOneMonth(resource.dueDate) : null,
    fromCharge: !isSubscriptionEvent,
    // Without an allowed payment link the event only updates a subscription already registered as ours.
    requireExisting: !productId,
  });
}

// atalho: base URL picked by ASAAS_ENVIRONMENT ('sandbox' -> api-sandbox); anything else = production.
export async function fetchAsaasCustomerEmail(customerId: string): Promise<string | null> {
  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) throw new Error('ASAAS_API_KEY not configured');
  const base = process.env.ASAAS_ENVIRONMENT === 'sandbox' ? 'https://api-sandbox.asaas.com' : 'https://api.asaas.com';
  const res = await fetch(`${base}/v3/customers/${encodeURIComponent(customerId)}`, {
    headers: { access_token: apiKey, 'User-Agent': 'roost-community', accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Asaas customer lookup failed: HTTP ${res.status}`);
  const customer = (await res.json()) as Record<string, unknown>;
  return typeof customer.email === 'string' && customer.email.includes('@') ? customer.email.trim().toLowerCase() : null;
}
