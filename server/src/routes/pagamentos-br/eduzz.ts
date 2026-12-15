// Advanx T197 etapa 5: Eduzz webhook (docs: https://developers.eduzz.com/docs/webhook,
// payloads in https://developers.eduzz.com/api/openapi -> webhooks "myeduzz.*").
// Body: { id, event, sentDate, data }. Header x-signature = hmac('sha256', secret, raw body).
import { csvSet, hmacSha256Hex, isoDate, normalizeEmail, obj, oneTimePeriodEnd, plusOneMonth, safeEqual, str, type Decision, type ExternalStatus, type ParsedEvent } from './comum.js';

export function eduzzConfigured(): boolean {
  return Boolean(process.env.EDUZZ_WEBHOOK_SECRET) && csvSet(process.env.EDUZZ_PRODUCT_IDS).size > 0;
}

// atalho: the docs say hmac('sha256', key, body) without naming the encoding; hex is assumed
// (base64 is accepted too). Confirm with the first real event in external_webhook_logs.
export function verifyEduzz(rawBody: Buffer, signature: string | undefined, secret = process.env.EDUZZ_WEBHOOK_SECRET || ''): boolean {
  if (!secret || !signature) return false;
  const hex = hmacSha256Hex(secret, rawBody);
  const b64 = Buffer.from(hex, 'hex').toString('base64');
  const got = signature.trim();
  return safeEqual(got.toLowerCase(), hex) || safeEqual(got, b64);
}

// data.contract.status enum from the Eduzz OpenAPI.
export function mapEduzzContractStatus(status: string): ExternalStatus {
  switch (status) {
    case 'upToDate':
    case 'trial':
      return 'active';
    case 'late':
    case 'defaulter':
      return 'past_due';
    case 'canceled':
    case 'suspended':
      return 'cancelled';
    case 'finished':
      return 'expired';
    default: // awaitingPayment, free, unknown
      return 'pending';
  }
}

export function parseEduzz(body: unknown, allowedProducts = csvSet(process.env.EDUZZ_PRODUCT_IDS)): ParsedEvent {
  const root = obj(body);
  const data = obj(root.data);
  const eventType = str(root.event) || 'unknown';
  const eventId = str(root.id) || '';
  const decide = (decision: Decision): ParsedEvent => ({ eventId, eventType, decision });
  const contract = obj(data.contract);
  const externalId = str(contract.id);

  if (eventType === 'myeduzz.contract_created' || eventType === 'myeduzz.contract_updated') {
    const products = Array.isArray(data.products) ? data.products.map(obj) : [];
    const productId = products
      .flatMap((p) => [str(p.id), str(obj(p.plan).id)])
      .find((id) => id && allowedProducts.has(id)) || null;
    if (!productId) return decide({ action: 'ignore', reason: 'product not in EDUZZ_PRODUCT_IDS' });
    if (!externalId) return decide({ action: 'ignore', reason: 'contract without id' });
    const status = mapEduzzContractStatus(str(contract.status) || '');
    return decide({
      action: 'upsert',
      externalId,
      status,
      email: normalizeEmail(obj(data.customer).email),
      productId,
      periodEnd: status === 'active' ? isoDate(obj(contract.recurrence).nextDue) : null,
    });
  }

  const invoiceStatus: Record<string, ExternalStatus> = {
    'myeduzz.invoice_paid': 'active',
    'myeduzz.invoice_refunded': 'refunded',
    'myeduzz.invoice_chargeback': 'chargeback',
  };
  const status = invoiceStatus[eventType];
  if (!status) return decide({ action: 'ignore', reason: `event ${eventType} not handled` });
  const items = Array.isArray(data.items) ? data.items.map(obj) : [];
  const productId = items.map((i) => str(i.productId)).find((id) => id && allowedProducts.has(id)) || null;
  if (!productId) return decide({ action: 'ignore', reason: 'product not in EDUZZ_PRODUCT_IDS' });
  if (!externalId) {
    // Single sale (no contract): the invoice grants ACCESS_MONTHS from paidAt. Prefixed so an
    // invoice id never collides with a contract id (both numeric) in the same table.
    const invoiceId = str(data.id);
    if (!invoiceId) return decide({ action: 'ignore', reason: 'invoice without id' });
    return decide({
      action: 'upsert',
      externalId: `invoice-${invoiceId}`,
      status,
      email: normalizeEmail(obj(data.buyer).email),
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
    email: normalizeEmail(obj(data.buyer).email),
    productId,
    // A paid invoice covers dueDate + 1 cycle; the next contract_updated brings recurrence.nextDue.
    periodEnd: status === 'active' ? plusOneMonth(data.dueDate) : null,
    fromCharge: true,
  });
}
