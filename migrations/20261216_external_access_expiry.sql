-- T197 etapa 5: external access really ends at current_period_end (+3-day grace).
-- Problem: has_premium_access() also accepts profiles.membership_type = 'premium', and that flag only
-- goes back to 'free' when a webhook calls sync_external_membership(). A one-time purchase (6 months)
-- gets no webhook at the end, so access never ended. This function marks lapsed rows as 'expired'
-- and re-syncs their users; the server calls it every hour (pagamentos-br/expiry.ts).
-- Additive only. Run once after 20261215_external_subscriptions.sql. Rollback at the end.
BEGIN;

CREATE OR REPLACE FUNCTION public.expire_external_subscriptions()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_user UUID;
    v_count INTEGER;
BEGIN
    -- Same grace as has_active_external_subscription(): 3 days after current_period_end.
    WITH lapsed AS (
        UPDATE external_subscriptions
        SET status = 'expired', last_event_type = 'access_expired', last_event_at = NOW()
        WHERE status = 'active' AND current_period_end IS NOT NULL
          AND current_period_end + INTERVAL '3 days' <= NOW()
        RETURNING user_id
    )
    SELECT COUNT(*) INTO v_count FROM lapsed;

    -- Re-sync every linked user whose external rows are all inactive while the profile is still premium.
    -- sync_external_membership keeps premium for Stripe, other active rows and manual premium.
    FOR v_user IN
        SELECT DISTINCT e.user_id FROM external_subscriptions e
        JOIN profiles p ON p.id = e.user_id
        WHERE e.status = 'expired' AND p.membership_type = 'premium' AND NOT p.premium_manual
          AND NOT public.has_active_external_subscription(e.user_id)
    LOOP
        PERFORM public.sync_external_membership(v_user);
    END LOOP;
    RETURN v_count;
END $$;

REVOKE ALL ON FUNCTION public.expire_external_subscriptions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_external_subscriptions() TO service_role;

COMMIT;

-- ROLLBACK
-- DROP FUNCTION IF EXISTS public.expire_external_subscriptions();
-- (rows already set to 'expired' stay so; a new paid event reactivates them, 'expired' is not an ended status)
