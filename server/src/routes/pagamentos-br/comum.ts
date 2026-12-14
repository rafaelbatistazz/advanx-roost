// Advanx T197 etapa 5: shared types and helpers for the Cakto/Eduzz/Asaas webhooks.
// Pure code only (no Supabase import), so the tests load it without env.
import { createHmac, timingSafeEqual } from 'node:crypto';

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
    };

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
