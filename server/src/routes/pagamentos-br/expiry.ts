// Advanx T197 etapa 5: ends external access at current_period_end (+3-day grace).
// A one-time purchase gets no webhook when its months end, so the server asks the database
// every hour (migration 20261216_external_access_expiry.sql). Same pattern as demo-maintenance.
import type { SupabaseClient } from '@supabase/supabase-js';

export function startExternalAccessExpiry(db: SupabaseClient): () => void {
  const run = async () => {
    const { data, error } = await db.rpc('expire_external_subscriptions');
    if (error) console.error('[External access] expiry failed:', error.message);
    else if (data) console.log(`[External access] expired ${data} subscription(s)`);
  };
  void run();
  const timer = setInterval(() => void run(), 60 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}
