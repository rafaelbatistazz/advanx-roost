-- T197 etapa 1: allow 'r2' (Cloudflare R2) as a lesson video source.
-- Additive only: the CHECK on recordings.video_platform is widened from
-- ('youtube','vimeo') to ('youtube','vimeo','r2'). No column, row or policy is
-- removed or changed; every existing row already satisfies the new rule.
-- Review before applying; run once inside a transaction.
BEGIN;

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.recordings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%video_platform%'
  LOOP
    EXECUTE format('ALTER TABLE public.recordings DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.recordings
  ADD CONSTRAINT recordings_video_platform_check
  CHECK (video_platform IN ('youtube', 'vimeo', 'r2'));

COMMIT;

-- Rollback (only if no row uses 'r2'):
-- ALTER TABLE public.recordings DROP CONSTRAINT recordings_video_platform_check;
-- ALTER TABLE public.recordings ADD CONSTRAINT recordings_video_platform_check
--   CHECK (video_platform IN ('youtube', 'vimeo'));
