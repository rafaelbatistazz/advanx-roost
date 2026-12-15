// Advanx T197 etapa 5: premium access from monthly subscriptions on Cakto, Eduzz and Asaas.
// Mounted in server/src/index.ts with express.raw (Eduzz signs the raw body), before the JSON parser.
// Same pattern as stripe-webhook.ts: idempotent event log, status map, cache invalidation.
import { Router, Request, Response } from 'express';
import { supabaseAdmin } from '../../lib/supabase.js';
import { invalidateWebhookRelatedCaches } from '../../services/cache.js';
import { caktoConfigured, parseCakto, verifyCakto } from './cakto.js';
import { eduzzConfigured, parseEduzz, verifyEduzz } from './eduzz.js';
import { asaasConfigured, fetchAsaasCustomerEmail, parseAsaas, verifyAsaas } from './asaas.js';
import { isStaleReactivation, laterPeriodEnd, type Decision, type ParsedEvent, type Provider } from './comum.js';

export const pagamentosBrRouter = Router();

type Upsert = Extract<Decision, { action: 'upsert' }>;

async function applyDecision(provider: Provider, d: Upsert, eventType: string, payload: unknown): Promise<string> {
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('external_subscriptions')
    .select('id, user_id, email, status, current_period_end')
    .eq('provider', provider)
    .eq('external_id', d.externalId)
    .maybeSingle();
  if (lookupError) throw new Error(`External subscription lookup failed: ${lookupError.message}`);
  if (d.requireExisting && !existing) return 'ignored: subscription not registered as ours';
  if (isStaleReactivation(existing?.status, d)) return `ignored: late charge on ${existing?.status} subscription`;

  let email = d.email;
  if (!email && !existing?.email && provider === 'asaas' && d.customerId) {
    email = await fetchAsaasCustomerEmail(d.customerId);
  }

  const row: Record<string, unknown> = {
    provider,
    external_id: d.externalId,
    last_event_type: eventType,
    last_event_at: new Date().toISOString(),
    payload,
  };
  if (d.status) row.status = d.status;
  else if (!existing) row.status = 'pending';
  if (email) row.email = email;
  if (d.customerId) row.external_customer_id = d.customerId;
  if (d.productId) row.product_id = d.productId;
  // One-time purchase: the first paid event sets the end; resent/later events never extend it.
  const periodEnd = d.oneTime && existing?.current_period_end ? null : laterPeriodEnd(existing?.current_period_end, d.periodEnd);
  if (periodEnd) row.current_period_end = periodEnd;

  const { data: saved, error: upsertError } = await supabaseAdmin
    .from('external_subscriptions')
    .upsert(row, { onConflict: 'provider,external_id' })
    .select('user_id')
    .single();
  if (upsertError) throw new Error(`External subscription upsert failed: ${upsertError.message}`);

  // No user yet: stays pending; the DB trigger links it when this e-mail signs up and is confirmed.
  if (!saved?.user_id) return 'saved: waiting for sign-up';

  const { error: syncError } = await supabaseAdmin.rpc('sync_external_membership', { p_user_id: saved.user_id });
  if (syncError) throw new Error(`Membership sync failed: ${syncError.message}`);
  await invalidateWebhookRelatedCaches(saved.user_id);
  return 'saved';
}

async function handleEvent(provider: Provider, parsed: ParsedEvent, payload: unknown, req: Request, res: Response) {
  if (!parsed.eventId) return res.status(400).json({ error: 'Missing event id' });
  const tag = `[${provider} Webhook]`;

  const { data: existingLog, error: existingError } = await supabaseAdmin
    .from('external_webhook_logs')
    .select('id, processed')
    .eq('provider', provider)
    .eq('event_id', parsed.eventId)
    .maybeSingle();
  if (existingError) {
    console.error(`${tag} Idempotency lookup failed:`, existingError);
    return res.status(500).json({ error: 'Could not verify webhook idempotency' });
  }
  if (existingLog?.processed) return res.status(200).json({ received: true, duplicate: true });

  let logId = existingLog?.id as string | undefined;
  try {
    if (logId) {
      const { error } = await supabaseAdmin.from('external_webhook_logs')
        .update({ processed: false, error_message: null, processed_at: null, payload })
        .eq('id', logId);
      if (error) throw error;
    } else {
      const { data, error } = await supabaseAdmin.from('external_webhook_logs')
        .insert({
          provider,
          event_id: parsed.eventId,
          event_type: parsed.eventType,
          payload,
          ip_address: req.ip || (req.headers['x-forwarded-for'] as string) || null,
        })
        .select('id')
        .single();
      if (error || !data?.id) throw error || new Error('Event log did not return an id');
      logId = data.id as string;
    }
  } catch (error) {
    console.error(`${tag} Event persistence failed:`, error);
    return res.status(500).json({ error: 'Could not persist webhook event' });
  }

  const finish = async (errorMessage: string | null) => {
    const { error } = await supabaseAdmin.from('external_webhook_logs')
      .update({ processed: !errorMessage, error_message: errorMessage, processed_at: new Date().toISOString() })
      .eq('id', logId!);
    if (error) throw new Error(`Failed to update event log: ${error.message}`);
  };

  try {
    const d = parsed.decision;
    const result = d.action === 'ignore' ? `ignored: ${d.reason}` : await applyDecision(provider, d, parsed.eventType, payload);
    console.log(`${tag} ${parsed.eventType} ${parsed.eventId}: ${result}`);
    await finish(null);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`${tag} Error processing ${parsed.eventType}:`, err);
    try { await finish(message); } catch (logError) { console.error(`${tag} Failed to record processing failure:`, logError); }
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
  return res.status(200).json({ received: true });
}

function readJson(req: Request): unknown {
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  return JSON.parse(raw);
}

pagamentosBrRouter.post('/cakto', async (req: Request, res: Response) => {
  if (!caktoConfigured()) return res.status(503).json({ error: 'Cakto webhook not configured' });
  let body: unknown;
  try { body = readJson(req); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  if (!verifyCakto(body)) return res.status(401).json({ error: 'Invalid secret' });
  const payload = { ...(body as Record<string, unknown>) };
  delete payload.secret; // never store the secret
  return handleEvent('cakto', parseCakto(body), payload, req, res);
});

pagamentosBrRouter.post('/eduzz', async (req: Request, res: Response) => {
  if (!eduzzConfigured()) return res.status(503).json({ error: 'Eduzz webhook not configured' });
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!verifyEduzz(raw, req.headers['x-signature'] as string | undefined)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }
  let body: unknown;
  try { body = readJson(req); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  const producer = (body as { data?: { producer?: Record<string, unknown> } })?.data?.producer;
  if (producer && typeof producer === 'object') delete producer.originSecret; // invoice events carry the producer's origin key
  return handleEvent('eduzz', parseEduzz(body), body, req, res);
});

pagamentosBrRouter.post('/asaas', async (req: Request, res: Response) => {
  if (!asaasConfigured()) return res.status(503).json({ error: 'Asaas webhook not configured' });
  if (!verifyAsaas(req.headers['asaas-access-token'] as string | undefined)) {
    return res.status(401).json({ error: 'Invalid access token' });
  }
  let body: unknown;
  try { body = readJson(req); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  return handleEvent('asaas', parseAsaas(body), body, req, res);
});
