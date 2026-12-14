import { Router, type Request } from 'express';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';
import { z } from 'zod';
import { createUserScopedClient, supabaseAdmin } from '../lib/supabase.js';

// Optional Cloudflare R2 source for classroom lesson videos. It is separate from
// the main S3 storage (AWS_S3_BUCKET/S3_ENDPOINT), which stays untouched. When the
// R2_ROOST_* variables are absent, these routes answer 503 and nothing else changes.
export const r2VideoRouter = Router();

const bucket = process.env.R2_ROOST_BUCKET?.trim() || '';
const endpoint = process.env.R2_ROOST_ENDPOINT?.trim().replace(/\/+$/, '') || '';
const accessKeyId = process.env.R2_ROOST_ACCESS_KEY_ID?.trim() || '';
const secretAccessKey = process.env.R2_ROOST_SECRET_ACCESS_KEY?.trim() || '';
const r2Client = bucket && endpoint && accessKeyId && secretAccessKey
  ? new S3Client({
      region: 'auto',
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
      // Without this, recent SDKs add checksum params the browser PUT cannot satisfy.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  : null;

const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_VIDEO_SIZE = 5 * 1024 * 1024 * 1024; // R2 single PUT limit (5 GiB)
const UPLOAD_URL_TTL = 60 * 60;
const PLAY_URL_TTL = 30 * 60; // the player fetches a fresh URL when this one expires

async function authenticateUser(req: Request) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7);
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : { user: data.user, token };
}

const uploadSchema = z.object({
  groupId: z.string().uuid(),
  fileName: z.string().min(1).max(300),
  contentType: z.string().refine((value) => VIDEO_TYPES.has(value)),
  size: z.number().int().positive().max(MAX_VIDEO_SIZE),
});

// Pre-signed PUT so the browser sends the video straight to R2 (no 100 MB server limit).
r2VideoRouter.post('/upload-url', async (req, res) => {
  if (!r2Client) return res.status(503).json({ error: 'Cloudflare R2 is not configured' });
  const auth = await authenticateUser(req);
  if (!auth) return res.status(401).json({ error: 'Authentication required' });
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid video upload request' });
  const { groupId, fileName, contentType, size } = parsed.data;

  // Same rule as the recordings INSERT policy: group admin/moderator or platform admin.
  const [{ data: isPlatformAdmin }, { data: isGroupAdmin }] = await Promise.all([
    supabaseAdmin.rpc('is_platform_admin', { user_uuid: auth.user.id }),
    supabaseAdmin.rpc('is_group_admin_or_mod', { group_id: groupId, user_id: auth.user.id }),
  ]);
  if (!isPlatformAdmin && !isGroupAdmin) return res.status(403).json({ error: 'Not allowed to add lessons to this group' });

  const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-180);
  const key = `lessons/${groupId}/${Date.now()}-${crypto.randomUUID()}-${cleanName}`;
  try {
    const uploadUrl = await getSignedUrl(r2Client, new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    }), { expiresIn: UPLOAD_URL_TTL });
    return res.json({ key, uploadUrl });
  } catch (error) {
    console.error('[R2] Upload URL failed:', error);
    return res.status(500).json({ error: 'Failed to prepare upload' });
  }
});

// Short-lived pre-signed GET, only after RLS confirms the user can see the lesson.
r2VideoRouter.get('/play/:recordingId', async (req, res) => {
  if (!r2Client) return res.status(503).json({ error: 'Cloudflare R2 is not configured' });
  const auth = await authenticateUser(req);
  if (!auth) return res.status(401).json({ error: 'Authentication required' });
  if (!z.string().uuid().safeParse(req.params.recordingId).success) return res.status(400).json({ error: 'Invalid lesson' });

  const { data: recording } = await createUserScopedClient(auth.token)
    .from('recordings')
    .select('group_id, video_platform, video_id')
    .eq('id', req.params.recordingId)
    .maybeSingle();
  if (!recording) return res.status(403).json({ error: 'Video access denied' });
  const key = recording.video_id as string;
  if (recording.video_platform !== 'r2' || !key.startsWith(`lessons/${recording.group_id}/`) || key.includes('..')) {
    return res.status(404).json({ error: 'Video not found' });
  }
  try {
    const url = await getSignedUrl(r2Client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: PLAY_URL_TTL });
    res.setHeader('Cache-Control', 'private,no-store');
    return res.json({ url });
  } catch (error) {
    console.error('[R2] Play URL failed:', error);
    return res.status(500).json({ error: 'Failed to load video' });
  }
});

// True when another lesson still points at this file, or when that cannot be checked.
async function keyStillUsed(key: string): Promise<boolean> {
  const { count, error } = await supabaseAdmin
    .from('recordings')
    .select('id', { count: 'exact', head: true })
    .eq('video_platform', 'r2')
    .eq('video_id', key);
  if (error) console.error('[R2] Could not check other lessons for the video:', error.message);
  return Boolean(error) || (count ?? 0) > 0;
}

// Removes a lesson video after its recording row is gone. The key must live under the
// lesson's own group (video_id is not locked by RLS, so a moderator of group A could point
// a lesson at a group B file) and no other lesson may still use it. Never throws: a failure
// only leaves an orphan file in the bucket, so the lesson deletion still succeeds.
export async function deleteR2LessonVideo(
  key: string,
  groupId: string,
  client: Pick<S3Client, 'send'> | null = r2Client,
  stillUsed: (key: string) => Promise<boolean> = keyStillUsed,
): Promise<boolean> {
  if (!client || !groupId || !key.startsWith(`lessons/${groupId}/`) || key.includes('..')) {
    console.error('[R2] Lesson video not deleted (R2 not configured or key outside the lesson group):', key);
    return false;
  }
  if (await stillUsed(key)) return false;
  try {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (error) {
    console.error('[R2] Delete failed, orphan file left in bucket:', key, error);
    return false;
  }
}

// Panel deletion of an R2 lesson: RLS decides (same rule as the direct delete), then the file goes.
r2VideoRouter.delete('/recordings/:recordingId', async (req, res) => {
  const auth = await authenticateUser(req);
  if (!auth) return res.status(401).json({ error: 'Authentication required' });
  if (!z.string().uuid().safeParse(req.params.recordingId).success) return res.status(400).json({ error: 'Invalid lesson' });

  const { data: deleted, error } = await createUserScopedClient(auth.token)
    .from('recordings')
    .delete()
    .eq('id', req.params.recordingId)
    .select('group_id, video_platform, video_id')
    .maybeSingle();
  if (error) {
    console.error('[R2] Lesson delete failed:', error);
    return res.status(500).json({ error: 'Failed to delete lesson' });
  }
  if (!deleted) return res.status(404).json({ error: 'Lesson not found' });
  if (deleted.video_platform === 'r2') await deleteR2LessonVideo(deleted.video_id as string, deleted.group_id as string);
  return res.json({ deleted: req.params.recordingId });
});
