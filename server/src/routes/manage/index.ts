import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { z } from 'zod';
import { supabaseAdmin } from '../../lib/supabase.js';
import { invalidateUserProfile } from '../../services/cache.js';
import { deleteR2LessonVideo } from '../r2-video.js';
import { requireManageKey } from './auth.js';
import {
  groupCreateSchema, groupUpdateSchema, issues, memberCreateSchema, memberSuspendSchema,
  moduleCreateSchema, moduleUpdateSchema, pageSchema, parseVideoUrl, recordingCreateSchema,
  recordingUpdateSchema, uuid,
} from './schemas.js';

// Advanx T197: server-to-server management API (docs/API-GESTAO.md).
// Rule: nothing is deleted except the single item named in an explicit DELETE.
export const manageRouter = Router();

manageRouter.use(rateLimit({ windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many management requests' } }));
manageRouter.use(requireManageKey);

function parse<T extends z.ZodTypeAny>(schema: T, value: unknown, res: Response): z.infer<T> | null {
  const parsed = schema.safeParse(value ?? {});
  if (parsed.success) return parsed.data;
  res.status(400).json({ error: 'Invalid request', details: issues(parsed.error) });
  return null;
}

function param(req: Request, res: Response, name: string): string | null {
  const value = req.params[name];
  if (uuid.safeParse(value).success) return value as string;
  res.status(400).json({ error: `Invalid ${name}: expected a UUID` });
  return null;
}

function dbError(res: Response, error: { code?: string; message: string }) {
  const status = ({ '23505': 409, '23503': 400, '23514': 400, '22P02': 400 } as Record<string, number>)[error.code || ''];
  if (status) return res.status(status).json({ error: error.message, code: error.code });
  console.error('[Manage] Database error:', error);
  return res.status(500).json({ error: 'Database error' });
}

function emptyPatch(data: object, res: Response) {
  if (Object.keys(data).length > 0) return false;
  res.status(400).json({ error: 'Nothing to update' });
  return true;
}

// groups.created_by, modules.created_by and recordings.published_by are NOT NULL:
// rows created by the API are attributed to this admin profile.
function actorId(res: Response): string | null {
  const actor = process.env.ROOST_MANAGE_ACTOR_ID?.trim() || '';
  if (uuid.safeParse(actor).success) return actor;
  res.status(503).json({ error: 'ROOST_MANAGE_ACTOR_ID is not configured' });
  return null;
}

async function moduleInGroup(moduleId: string, groupId: string) {
  const { data } = await supabaseAdmin.from('modules').select('id').eq('id', moduleId).eq('group_id', groupId).maybeSingle();
  return Boolean(data);
}

// ---- Groups / courses ----
manageRouter.get('/groups', async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('groups').select('*').order('created_at');
  return error ? dbError(res, error) : res.json(data);
});

manageRouter.post('/groups', async (req, res) => {
  const body = parse(groupCreateSchema, req.body, res); if (!body) return;
  const actor = actorId(res); if (!actor) return;
  // Same slug rule as generateSlug() in src/services/group.ts.
  const slug = body.slug || body.name.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return res.status(400).json({ error: 'Could not derive a slug from name; send slug' });
  const { data, error } = await supabaseAdmin.from('groups').insert({ ...body, slug, created_by: actor }).select().single();
  return error ? dbError(res, error) : res.status(201).json(data);
});

manageRouter.patch('/groups/:groupId', async (req, res) => {
  const id = param(req, res, 'groupId'); if (!id) return;
  const body = parse(groupUpdateSchema, req.body, res); if (!body || emptyPatch(body, res)) return;
  const { data, error } = await supabaseAdmin.from('groups').update(body).eq('id', id).select().maybeSingle();
  if (error) return dbError(res, error);
  return data ? res.json(data) : res.status(404).json({ error: 'Group not found' });
});

// ---- Modules ----
manageRouter.get('/groups/:groupId/modules', async (req, res) => {
  const id = param(req, res, 'groupId'); if (!id) return;
  const { data, error } = await supabaseAdmin.from('modules').select('*').eq('group_id', id).order('display_order');
  return error ? dbError(res, error) : res.json(data);
});

manageRouter.post('/modules', async (req, res) => {
  const body = parse(moduleCreateSchema, req.body, res); if (!body) return;
  const actor = actorId(res); if (!actor) return;
  const { data, error } = await supabaseAdmin.from('modules').insert({ ...body, created_by: actor }).select().single();
  return error ? dbError(res, error) : res.status(201).json(data);
});

manageRouter.patch('/modules/:moduleId', async (req, res) => {
  const id = param(req, res, 'moduleId'); if (!id) return;
  const body = parse(moduleUpdateSchema, req.body, res); if (!body || emptyPatch(body, res)) return;
  const { data, error } = await supabaseAdmin.from('modules').update(body).eq('id', id).select().maybeSingle();
  if (error) return dbError(res, error);
  return data ? res.json(data) : res.status(404).json({ error: 'Module not found' });
});

// ---- Recordings / lessons ----
manageRouter.get('/groups/:groupId/recordings', async (req, res) => {
  const id = param(req, res, 'groupId'); if (!id) return;
  let query = supabaseAdmin.from('recordings').select('*').eq('group_id', id);
  if (req.query.module_id !== undefined) {
    if (!uuid.safeParse(req.query.module_id).success) return res.status(400).json({ error: 'Invalid module_id: expected a UUID' });
    query = query.eq('module_id', req.query.module_id as string);
  }
  const { data, error } = await query.order('display_order').order('created_at');
  return error ? dbError(res, error) : res.json(data);
});

manageRouter.post('/recordings', async (req, res) => {
  const body = parse(recordingCreateSchema, req.body, res); if (!body) return;
  const video = parseVideoUrl(body.video_url);
  if (!video) return res.status(400).json({ error: 'video_url must be a YouTube or Vimeo link' });
  if (body.module_id && !await moduleInGroup(body.module_id, body.group_id)) {
    return res.status(400).json({ error: 'module_id does not belong to group_id' });
  }
  const actor = actorId(res); if (!actor) return;
  const row = { ...body, video_platform: video.video_platform, video_id: video.video_id, thumbnail_url: body.thumbnail_url ?? video.thumbnail_url, published_by: actor };
  const { data, error } = await supabaseAdmin.from('recordings').insert(row).select().single();
  return error ? dbError(res, error) : res.status(201).json(data);
});

manageRouter.patch('/recordings/:recordingId', async (req, res) => {
  const id = param(req, res, 'recordingId'); if (!id) return;
  const body = parse(recordingUpdateSchema, req.body, res); if (!body || emptyPatch(body, res)) return;
  const { data: current, error: findError } = await supabaseAdmin.from('recordings').select('group_id, video_platform').eq('id', id).maybeSingle();
  if (findError) return dbError(res, findError);
  if (!current) return res.status(404).json({ error: 'Recording not found' });
  // Swapping the link would orphan the file in R2; delete the lesson and create a new one instead.
  if (body.video_url && current.video_platform === 'r2') {
    return res.status(409).json({ error: 'This lesson plays a video stored in Cloudflare R2; video_url cannot be changed. Delete the lesson and create a new one.' });
  }
  if (body.module_id && !await moduleInGroup(body.module_id, current.group_id)) {
    return res.status(400).json({ error: 'module_id does not belong to the recording group' });
  }
  const update: Record<string, unknown> = { ...body };
  if (body.video_url) {
    const video = parseVideoUrl(body.video_url);
    if (!video) return res.status(400).json({ error: 'video_url must be a YouTube or Vimeo link' });
    Object.assign(update, { video_platform: video.video_platform, video_id: video.video_id });
  }
  const { data, error } = await supabaseAdmin.from('recordings').update(update).eq('id', id).select().single();
  return error ? dbError(res, error) : res.json(data);
});

// Deletes this one recording. The database also removes its own comments and
// lesson completions (ON DELETE CASCADE in schema.sql); an R2 lesson also loses its video file.
manageRouter.delete('/recordings/:recordingId', async (req, res) => {
  const id = param(req, res, 'recordingId'); if (!id) return;
  const { data, error } = await supabaseAdmin.from('recordings').delete().eq('id', id).select('id, group_id, video_platform, video_id').maybeSingle();
  if (error) return dbError(res, error);
  if (data?.video_platform === 'r2') await deleteR2LessonVideo(data.video_id as string, data.group_id as string);
  return data ? res.json({ deleted: data.id }) : res.status(404).json({ error: 'Recording not found' });
});

// ---- Members (platform accounts) ----
manageRouter.get('/members', async (req, res) => {
  const query = parse(pageSchema, req.query, res); if (!query) return;
  const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: query.page, perPage: query.per_page });
  if (error) return res.status(502).json({ error: 'Could not list users' });
  const ids = data.users.map((user) => user.id);
  const { data: profiles, error: profileError } = ids.length
    ? await supabaseAdmin.from('profiles').select('id, username, display_name, role, membership_type, is_banned, ban_expires_at').in('id', ids)
    : { data: [], error: null };
  if (profileError) return dbError(res, profileError);
  const byId = new Map((profiles || []).map((profile) => [profile.id, profile]));
  return res.json({
    page: query.page,
    per_page: query.per_page,
    members: data.users.map((user) => ({ id: user.id, email: user.email, created_at: user.created_at, last_sign_in_at: user.last_sign_in_at, profile: byId.get(user.id) || null })),
  });
});

// Adds a member by e-mail: returns the existing account or sends a Supabase invite.
manageRouter.post('/members', async (req, res) => {
  const body = parse(memberCreateSchema, req.body, res); if (!body) return;
  const { data: found, error: findError } = await supabaseAdmin.rpc('get_user_id_by_email', { user_email: body.email });
  if (findError) return dbError(res, findError);
  const existing = Array.isArray(found) ? found[0] : null;
  if (existing) return res.json({ id: existing.id, email: existing.email, created: false });
  const redirectTo = process.env.FRONTEND_URL || undefined;
  const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(body.email, {
    data: body.display_name ? { display_name: body.display_name } : undefined,
    redirectTo,
  });
  if (error || !data.user) return res.status(502).json({ error: `Invite failed: ${error?.message || 'unknown error'}` });
  return res.status(201).json({ id: data.user.id, email: data.user.email, created: true });
});

// "Remove" = suspend access (profiles.is_banned). Deleting the auth user would
// cascade to the member's posts, comments and history, so the API never does it.
manageRouter.delete('/members/:userId', async (req, res) => {
  const id = param(req, res, 'userId'); if (!id) return;
  const body = parse(memberSuspendSchema, req.body, res); if (!body) return;
  const { data: profile, error: findError } = await supabaseAdmin.from('profiles').select('role').eq('id', id).maybeSingle();
  if (findError) return dbError(res, findError);
  if (!profile) return res.status(404).json({ error: 'Member not found' });
  if (['admin', 'superadmin'].includes(profile.role)) return res.status(409).json({ error: 'Platform admins cannot be suspended through the API' });
  const actor = process.env.ROOST_MANAGE_ACTOR_ID?.trim();
  const { error } = await supabaseAdmin.from('profiles').update({
    is_banned: true, ban_reason: body.reason || 'Removed via management API', ban_expires_at: null,
    banned_by: actor && uuid.safeParse(actor).success ? actor : null, banned_at: new Date().toISOString(),
  }).eq('id', id);
  if (error) return dbError(res, error);
  await invalidateUserProfile(id);
  return res.json({ id, suspended: true });
});

manageRouter.post('/members/:userId/restore', async (req, res) => {
  const id = param(req, res, 'userId'); if (!id) return;
  // Read the previous suspension first so the caller keeps a record of it after the reset.
  const { data: previous, error: findError } = await supabaseAdmin.from('profiles').select('ban_reason, banned_by').eq('id', id).maybeSingle();
  if (findError) return dbError(res, findError);
  if (!previous) return res.status(404).json({ error: 'Member not found' });
  const { error } = await supabaseAdmin.from('profiles').update({
    is_banned: false, ban_reason: null, ban_expires_at: null, banned_by: null, banned_at: null,
  }).eq('id', id);
  if (error) return dbError(res, error);
  await invalidateUserProfile(id);
  return res.json({ id, suspended: false, previous_ban_reason: previous.ban_reason, previous_banned_by: previous.banned_by });
});

// ---- Group / course access (group_members) ----
manageRouter.get('/groups/:groupId/members', async (req, res) => {
  const id = param(req, res, 'groupId'); if (!id) return;
  const { data, error } = await supabaseAdmin.from('group_members')
    .select('user_id, role, joined_at, profile:profiles(username, display_name, membership_type, is_banned)')
    .eq('group_id', id).order('joined_at');
  return error ? dbError(res, error) : res.json(data);
});

// Grants access. Idempotent: an existing membership (and its role) is kept as is.
manageRouter.put('/groups/:groupId/members/:userId', async (req, res) => {
  const groupId = param(req, res, 'groupId'); if (!groupId) return;
  const userId = param(req, res, 'userId'); if (!userId) return;
  const { error } = await supabaseAdmin.from('group_members')
    .upsert({ group_id: groupId, user_id: userId, role: 'member' }, { onConflict: 'group_id,user_id', ignoreDuplicates: true });
  if (error) return dbError(res, error);
  const { data, error: readError } = await supabaseAdmin.from('group_members').select('group_id, user_id, role, joined_at')
    .eq('group_id', groupId).eq('user_id', userId).single();
  return readError ? dbError(res, readError) : res.json(data);
});

// Revokes access: deletes only this one membership row. Group admins are refused
// so the API cannot leave a group without its owner.
manageRouter.delete('/groups/:groupId/members/:userId', async (req, res) => {
  const groupId = param(req, res, 'groupId'); if (!groupId) return;
  const userId = param(req, res, 'userId'); if (!userId) return;
  const { data: member, error: findError } = await supabaseAdmin.from('group_members').select('id, role')
    .eq('group_id', groupId).eq('user_id', userId).maybeSingle();
  if (findError) return dbError(res, findError);
  if (!member) return res.status(404).json({ error: 'Membership not found' });
  if (member.role === 'admin') return res.status(409).json({ error: 'Group admins cannot be removed through the API' });
  const { error } = await supabaseAdmin.from('group_members').delete().eq('id', member.id);
  return error ? dbError(res, error) : res.json({ group_id: groupId, user_id: userId, removed: true });
});

// Unknown /api/v1/manage paths stop here so the key never reaches the JWT middleware.
manageRouter.use((_req, res) => res.status(404).json({ error: 'Not found' }));
