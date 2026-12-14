-- T197 etapa 5: premium access from monthly subscriptions paid on Cakto, Eduzz or Asaas.
-- Additive only: two new tables, new helper functions/triggers, and
-- has_active_subscription / has_premium_access now also accept an active
-- external subscription (Stripe logic is kept exactly as it was).
-- Review before applying; run once. Rollback script at the end of this file.
BEGIN;

-- 1. External subscriptions (one row per subscription/contract on the platform)
CREATE TABLE IF NOT EXISTS public.external_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL CHECK (provider IN ('cakto', 'eduzz', 'asaas')),
    external_id TEXT NOT NULL,                 -- Cakto subscription.id, Eduzz contract.id, Asaas subscription id
    external_customer_id TEXT,                 -- Asaas customer id (cus_...), when known
    product_id TEXT,                           -- product/plan/payment link that granted access
    email TEXT,                                -- buyer e-mail, used to link the Roost user
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,  -- NULL = pending until the e-mail signs up
    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN ('active', 'pending', 'past_due', 'cancelled', 'refunded', 'chargeback', 'expired')
    ),
    current_period_end TIMESTAMPTZ,
    last_event_type TEXT,
    last_event_at TIMESTAMPTZ,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,  -- last payload received
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT external_subscriptions_provider_external_id_key UNIQUE (provider, external_id)
);

CREATE INDEX IF NOT EXISTS idx_external_subscriptions_user_id ON public.external_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_external_subscriptions_email ON public.external_subscriptions(lower(email));
CREATE INDEX IF NOT EXISTS idx_external_subscriptions_status ON public.external_subscriptions(status);

DROP TRIGGER IF EXISTS update_external_subscriptions_updated_at ON public.external_subscriptions;
CREATE TRIGGER update_external_subscriptions_updated_at BEFORE UPDATE ON public.external_subscriptions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. Webhook log; UNIQUE (provider, event_id) is the idempotency key
CREATE TABLE IF NOT EXISTS public.external_webhook_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL CHECK (provider IN ('cakto', 'eduzz', 'asaas')),
    event_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    processed BOOLEAN DEFAULT FALSE,
    error_message TEXT,
    ip_address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    CONSTRAINT external_webhook_logs_provider_event_id_key UNIQUE (provider, event_id)
);

CREATE INDEX IF NOT EXISTS idx_external_webhook_logs_created_at ON public.external_webhook_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_external_webhook_logs_processed ON public.external_webhook_logs(processed);

-- 3. RLS like stripe_*: the user reads only their own subscription; logs are service-role only.
ALTER TABLE public.external_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_webhook_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own external subscriptions" ON public.external_subscriptions;
CREATE POLICY "Users can view own external subscriptions"
    ON public.external_subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.external_subscriptions, public.external_webhook_logs FROM anon, authenticated;
GRANT SELECT ON public.external_subscriptions TO authenticated;
GRANT ALL ON public.external_subscriptions, public.external_webhook_logs TO service_role;

-- 4. Manual premium: premium given by an admin is never removed by a webhook (Stripe or external).
-- Only admins can change membership_type from a user session (profiles guard trigger), so any
-- change with auth.uid() set is an admin action; service-role webhooks run with auth.uid() NULL.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS premium_manual BOOLEAN NOT NULL DEFAULT FALSE;
-- Premium that exists today was given by an admin or by Stripe; keep it manual unless Stripe backs it.
UPDATE public.profiles p SET premium_manual = TRUE
WHERE p.membership_type = 'premium' AND NOT p.premium_manual
  AND NOT EXISTS (SELECT 1 FROM stripe_subscriptions s WHERE s.user_id = p.id AND s.status IN ('active', 'trialing'));

CREATE OR REPLACE FUNCTION public.mark_premium_manual()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN NEW; END IF;  -- server/webhooks: keep whatever is there
    IF TG_OP = 'INSERT' THEN
        NEW.premium_manual := FALSE;
    ELSIF OLD.membership_type IS DISTINCT FROM NEW.membership_type THEN
        NEW.premium_manual := NEW.membership_type = 'premium';
    ELSE
        NEW.premium_manual := OLD.premium_manual;  -- users cannot set the flag themselves
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS mark_premium_manual ON public.profiles;
CREATE TRIGGER mark_premium_manual
    BEFORE INSERT OR UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.mark_premium_manual();

-- 5. Helpers
-- 3-day grace after current_period_end: renewals by Pix/boleto are often confirmed a day or two late.
-- Overdue/cancel/refund events still cut access immediately (status leaves 'active').
CREATE OR REPLACE FUNCTION public.has_active_external_subscription(p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (
        SELECT 1 FROM external_subscriptions e
        WHERE e.user_id = p_user_id AND e.status = 'active'
          AND (e.current_period_end IS NULL OR e.current_period_end + INTERVAL '3 days' > NOW())
    )
$$;

-- Sets profiles.membership_type from Stripe + external subscriptions (called by the webhooks).
CREATE OR REPLACE FUNCTION public.sync_external_membership(p_user_id UUID)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF p_user_id IS NULL THEN RETURN NULL; END IF;
    IF public.has_active_external_subscription(p_user_id)
       OR EXISTS (SELECT 1 FROM stripe_subscriptions WHERE user_id = p_user_id AND status IN ('active', 'trialing')) THEN
        UPDATE profiles SET membership_type = 'premium', updated_at = NOW()
        WHERE id = p_user_id AND membership_type IS DISTINCT FROM 'premium';
        RETURN 'premium';
    END IF;
    UPDATE profiles SET membership_type = 'free', updated_at = NOW()
    WHERE id = p_user_id AND membership_type = 'premium' AND NOT premium_manual;
    RETURN 'free';
END $$;

-- Fills user_id from a confirmed auth user with the same e-mail.
CREATE OR REPLACE FUNCTION public.external_subscription_link_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF NEW.user_id IS NULL AND NEW.email IS NOT NULL THEN
        SELECT u.id INTO NEW.user_id
        FROM auth.users u
        JOIN public.profiles p ON p.id = u.id
        WHERE lower(u.email) = lower(NEW.email) AND u.email_confirmed_at IS NOT NULL
        LIMIT 1;
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS external_subscription_link_user ON public.external_subscriptions;
CREATE TRIGGER external_subscription_link_user
    BEFORE INSERT OR UPDATE OF email, user_id ON public.external_subscriptions
    FOR EACH ROW EXECUTE FUNCTION public.external_subscription_link_user();

-- Links pending subscriptions when the buyer signs up / confirms the e-mail.
-- Only confirmed e-mails are linked, so nobody gets access by registering someone else's address.
CREATE OR REPLACE FUNCTION public.link_pending_external_subscriptions()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF NEW.email_confirmed_at IS NULL OR NEW.email IS NULL THEN RETURN NEW; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.id) THEN RETURN NEW; END IF;
    BEGIN
        UPDATE public.external_subscriptions SET user_id = NEW.id
        WHERE user_id IS NULL AND lower(email) = lower(NEW.email);
        IF FOUND THEN PERFORM public.sync_external_membership(NEW.id); END IF;
    EXCEPTION WHEN OTHERS THEN
        -- Never block sign-up/confirmation; the next webhook for this e-mail links it again.
        RAISE WARNING 'link_pending_external_subscriptions failed for %: %', NEW.id, SQLERRM;
    END;
    RETURN NEW;
END $$;

-- Name sorts after on_auth_user_created, so the profile already exists on INSERT.
DROP TRIGGER IF EXISTS on_auth_user_link_external_subs ON auth.users;
CREATE TRIGGER on_auth_user_link_external_subs
    AFTER INSERT OR UPDATE OF email_confirmed_at, email ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.link_pending_external_subscriptions();

-- The original Stripe webhook sets 'free' when no Stripe subscription is active;
-- keep 'premium' while an external subscription is still active.
CREATE OR REPLACE FUNCTION public.keep_premium_with_external()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF NEW.membership_type = 'free' AND OLD.membership_type = 'premium'
       AND (public.has_active_external_subscription(NEW.id)
            OR (OLD.premium_manual AND auth.uid() IS NULL)) THEN
        NEW.membership_type := 'premium';
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS keep_premium_with_external ON public.profiles;
CREATE TRIGGER keep_premium_with_external
    BEFORE UPDATE OF membership_type ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.keep_premium_with_external();

REVOKE ALL ON FUNCTION public.has_active_external_subscription(UUID),
    public.sync_external_membership(UUID),
    public.external_subscription_link_user(),
    public.link_pending_external_subscriptions(),
    public.keep_premium_with_external(),
    public.mark_premium_manual() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_active_external_subscription(UUID),
    public.sync_external_membership(UUID) TO service_role;

-- 6. Same bodies as schema.sql (latest versions) + "OR external subscription active".
CREATE OR REPLACE FUNCTION public.has_active_subscription(p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT public.is_session_allowed()
     AND (auth.uid() IS NULL OR p_user_id=auth.uid() OR public.is_platform_admin(auth.uid()))
     AND (
       EXISTS (
         SELECT 1 FROM stripe_subscriptions s
         WHERE s.user_id=p_user_id AND s.status IN ('active','trialing')
           AND (s.current_period_end IS NULL OR s.current_period_end>NOW())
       )
       OR public.has_active_external_subscription(p_user_id)
     )
$$;

CREATE OR REPLACE FUNCTION public.has_premium_access(p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT CASE WHEN auth.uid() IS NOT NULL AND NOT public.is_session_allowed() THEN FALSE
        WHEN auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid()
        AND NOT public.is_platform_admin(auth.uid()) THEN FALSE
        ELSE EXISTS (SELECT 1 FROM profiles WHERE id=p_user_id AND (membership_type='premium' OR role IN ('moderator','admin','superadmin')))
          OR EXISTS (SELECT 1 FROM stripe_subscriptions WHERE user_id=p_user_id AND status IN ('active','trialing'))
          OR public.has_active_external_subscription(p_user_id) END
$$;

COMMIT;

-- =============================================================================
-- ROLLBACK (run as one block; restores the original functions, drops only what this file created)
-- =============================================================================
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.has_active_subscription(p_user_id UUID)
-- RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
--   SELECT public.is_session_allowed()
--      AND (auth.uid() IS NULL OR p_user_id=auth.uid() OR public.is_platform_admin(auth.uid()))
--      AND EXISTS (
--        SELECT 1 FROM stripe_subscriptions s
--        WHERE s.user_id=p_user_id AND s.status IN ('active','trialing')
--          AND (s.current_period_end IS NULL OR s.current_period_end>NOW())
--      )
-- $$;
-- CREATE OR REPLACE FUNCTION public.has_premium_access(p_user_id UUID)
-- RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
--     SELECT CASE WHEN auth.uid() IS NOT NULL AND NOT public.is_session_allowed() THEN FALSE
--         WHEN auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM auth.uid()
--         AND NOT public.is_platform_admin(auth.uid()) THEN FALSE
--         ELSE EXISTS (SELECT 1 FROM profiles WHERE id=p_user_id AND (membership_type='premium' OR role IN ('moderator','admin','superadmin')))
--           OR EXISTS (SELECT 1 FROM stripe_subscriptions WHERE user_id=p_user_id AND status IN ('active','trialing')) END
-- $$;
-- DROP TRIGGER IF EXISTS keep_premium_with_external ON public.profiles;
-- DROP TRIGGER IF EXISTS mark_premium_manual ON public.profiles;
-- DROP FUNCTION IF EXISTS public.mark_premium_manual();
-- ALTER TABLE public.profiles DROP COLUMN IF EXISTS premium_manual;
-- DROP TRIGGER IF EXISTS on_auth_user_link_external_subs ON auth.users;
-- DROP FUNCTION IF EXISTS public.keep_premium_with_external();
-- DROP FUNCTION IF EXISTS public.link_pending_external_subscriptions();
-- DROP FUNCTION IF EXISTS public.sync_external_membership(UUID);
-- DROP TABLE IF EXISTS public.external_subscriptions;   -- also drops its triggers; export first if the data matters
-- DROP FUNCTION IF EXISTS public.external_subscription_link_user();
-- DROP FUNCTION IF EXISTS public.has_active_external_subscription(UUID);
-- DROP TABLE IF EXISTS public.external_webhook_logs;
-- COMMIT;
-- Note: users set to 'premium' by an external subscription keep membership_type='premium'
-- after rollback; review them with: SELECT user_id FROM external_subscriptions WHERE status='active';
-- (run that query BEFORE dropping the table).
