// Advanx T197 etapa 5: shared types and helpers for the Cakto/Eduzz/Asaas webhooks.
// Pure code only (no Supabase import), so the tests load it without env.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type Provider = 'cakto' | 'eduzz' | 'asaas';
export type ExternalStatus = 'active' | 'pending' | 'past_due' | 'cancelled' | 'refunded' | 'chargeback' | 'expired';

export type Decision =
  | { action: 'ignore'; reason: string }
  | {
      action: 'upsert';
      externalId: string;
      /** null = keep the stored status (new rows start as 'pending'). */
      status: ExternalStatus | null;
      email: string | null;
      customerId?: string | null;
      productId: string | null;
      periodEnd: string | null;
      /** true = only update a subscription we already registered (event not proven to be ours). */
      requireExisting?: boolean;
      /** true = event about one charge (not the subscription itself): a late one must not revive an ended subscription. */
      fromCharge?: boolean;
      /** true = one-time purchase (order/charge, no subscription): the first period end is kept, never extended. */
      oneTime?: boolean;
    };

/** Months of access bought by a one-time payment (community: R$ 297 = 6 months). */
export const ACCESS_MONTHS = 6;

export interface ParsedEvent {
  eventId: string;
  eventType: string;
  decision: Decision;
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function hmacSha256Hex(secret: string, body: Buffer | string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

export function csvSet(value: string | undefined): Set<string> {
  return new Set((value || '').split(',').map((v) => v.trim()).filter(Boolean));
}

export function str(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

export function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function isoDate(value: unknown): string | null {
  const s = str(value);
  if (!s) return null;
  const d = new Date(s.replace(/(\.\d{3})\d+/, '$1')); // Cakto sends microseconds
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function normalizeEmail(value: unknown): string | null {
  const s = str(value);
  return s && s.includes('@') ? s.toLowerCase() : null;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** periodEnd for a paid charge: due date + 1 month (all plans here are monthly). */
// atalho: assumes a monthly cycle; read the cycle from the subscription if other plans appear.
export function plusOneMonth(value: unknown): string | null {
  return plusMonths(value, 1);
}

export function plusMonths(value: unknown, months: number): string | null {
  const iso = isoDate(value);
  if (!iso) return null;
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // Jan 31 -> Feb 28/29, not Mar 3
  return d.toISOString();
}

/** Access end of a one-time purchase: first valid payment date + ACCESS_MONTHS, else now + ACCESS_MONTHS.
 *  Never null: a null period end means access forever. */
export function oneTimePeriodEnd(...dates: unknown[]): string {
  const paid = dates.map(isoDate).find(Boolean) || new Date().toISOString();
  return plusMonths(paid, ACCESS_MONTHS)!;
}

const ENDED = new Set(['cancelled', 'refunded', 'chargeback']);

/** A late paid charge never reactivates a cancelled/refunded/chargeback subscription. */
export function isStaleReactivation(storedStatus: string | null | undefined, d: { status: ExternalStatus | null; fromCharge?: boolean }): boolean {
  return Boolean(d.fromCharge && d.status === 'active' && storedStatus && ENDED.has(storedStatus));
}

/** Keeps the later period end, so an old charge never shortens access. */
export function laterPeriodEnd(stored: string | null | undefined, incoming: string | null): string | null {
  if (!incoming) return null;
  if (!stored) return incoming;
  const s = new Date(stored).getTime();
  return Number.isNaN(s) || new Date(incoming).getTime() > s ? incoming : null;
}
