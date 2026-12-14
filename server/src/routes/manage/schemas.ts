import { z } from 'zod';

// Limits mirror the CHECK constraints in schema.sql (groups name 2-100, slug format, layout_mode).
const text = (max: number) => z.string().trim().max(max);
const optionalUrl = z.string().trim().url().max(2000).nullable().optional();

export const uuid = z.string().uuid();

export const groupCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(100).regex(/^[a-z0-9-]+$/).optional(),
  description: text(5000).nullable().optional(),
  avatar_url: optionalUrl,
  cover_url: optionalUrl,
  is_private: z.boolean().optional(),
  is_premium: z.boolean().optional(),
  layout_mode: z.enum(['default', 'sidebar', 'learn']).optional(),
}).strict();
export const groupUpdateSchema = groupCreateSchema.partial().strict();

export const moduleCreateSchema = z.object({
  group_id: uuid,
  title: z.string().trim().min(1).max(200),
  description: text(5000).nullable().optional(),
  thumbnail_url: optionalUrl,
  display_order: z.number().int().min(0).max(100000).optional(),
}).strict();
export const moduleUpdateSchema = moduleCreateSchema.omit({ group_id: true }).partial().strict();

export const recordingCreateSchema = z.object({
  group_id: uuid,
  module_id: uuid.nullable().optional(),
  title: z.string().trim().min(1).max(200),
  description: text(10000).nullable().optional(),
  video_url: z.string().trim().url().max(2000),
  thumbnail_url: optionalUrl,
  display_order: z.number().int().min(0).max(100000).optional(),
}).strict();
export const recordingUpdateSchema = recordingCreateSchema.omit({ group_id: true }).partial().strict();

export const memberCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  display_name: z.string().trim().min(1).max(100).optional(),
}).strict();

export const memberSuspendSchema = z.object({
  reason: text(500).optional(),
}).strict();

export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(50),
});

// Same patterns as src/components/groups/AddRecordingModal.tsx (recordings.video_platform CHECK: youtube | vimeo).
export function parseVideoUrl(url: string) {
  const yt = url.match(/^(?:https?:\/\/)?(?:www\.)?(?:youtube\.com|youtu\.be)\/(?:watch\?v=)?([a-zA-Z0-9_-]{11})/);
  if (yt) return { video_platform: 'youtube' as const, video_id: yt[1], thumbnail_url: `https://img.youtube.com/vi/${yt[1]}/maxresdefault.jpg` };
  const vimeo = url.match(/^(?:https?:\/\/)?(?:www\.)?vimeo\.com\/([0-9]+)/);
  if (vimeo) return { video_platform: 'vimeo' as const, video_id: vimeo[1], thumbnail_url: `https://vumbnail.com/${vimeo[1]}.jpg` };
  return null;
}

export function issues(error: z.ZodError) {
  return error.issues.map((issue) => ({ field: issue.path.join('.') || '(body)', message: issue.message }));
}
