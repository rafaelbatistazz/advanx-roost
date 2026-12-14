// Run: cd server && npx tsx --test src/routes/manage/manage.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { requireManageKey } from './auth.js';
import { groupCreateSchema, memberCreateSchema, moduleUpdateSchema, pageSchema, parseVideoUrl, recordingCreateSchema } from './schemas.js';

const KEY = 'k'.repeat(40);

function call(authorization?: string) {
  const out = { status: 0, body: undefined as unknown, nextCalled: false };
  const res = {
    status(code: number) { out.status = code; return this; },
    json(body: unknown) { out.body = body; return this; },
  } as unknown as Response;
  const next: NextFunction = () => { out.nextCalled = true; };
  requireManageKey({ headers: { authorization } } as Request, res, next);
  return out;
}

test('503 when ROOST_MANAGE_API_KEY is missing or too short', () => {
  delete process.env.ROOST_MANAGE_API_KEY;
  assert.equal(call(`Bearer ${KEY}`).status, 503);
  process.env.ROOST_MANAGE_API_KEY = 'short';
  assert.equal(call('Bearer short').status, 503);
});

test('401 for missing, malformed or wrong key; next() only for the right key', () => {
  process.env.ROOST_MANAGE_API_KEY = KEY;
  assert.equal(call().status, 401);
  assert.equal(call(KEY).status, 401);
  assert.equal(call(`Bearer ${KEY}x`).status, 401);
  assert.equal(call('Bearer ').status, 401);
  const ok = call(`Bearer ${KEY}`);
  assert.equal(ok.nextCalled, true);
  assert.equal(ok.status, 0);
});

test('group validation follows the schema CHECKs and rejects unknown fields', () => {
  assert.equal(groupCreateSchema.safeParse({ name: 'Curso A' }).success, true);
  assert.equal(groupCreateSchema.safeParse({ name: 'A' }).success, false);
  assert.equal(groupCreateSchema.safeParse({ name: 'Curso', slug: 'Com Espaço' }).success, false);
  assert.equal(groupCreateSchema.safeParse({ name: 'Curso', layout_mode: 'grid' }).success, false);
  assert.equal(groupCreateSchema.safeParse({ name: 'Curso', created_by: 'x' }).success, false);
});

test('ids, sizes and types are validated', () => {
  const base = { group_id: 'f47ac10b-58cc-4372-a567-0e02b2c3d479', title: 'Aula 1', video_url: 'https://youtu.be/dQw4w9WgXcQ' };
  assert.equal(recordingCreateSchema.safeParse(base).success, true);
  assert.equal(recordingCreateSchema.safeParse({ ...base, group_id: '1' }).success, false);
  assert.equal(recordingCreateSchema.safeParse({ ...base, title: 'x'.repeat(201) }).success, false);
  assert.equal(recordingCreateSchema.safeParse({ ...base, display_order: '1' }).success, false);
  assert.equal(moduleUpdateSchema.safeParse({ group_id: base.group_id }).success, false);
  assert.equal(memberCreateSchema.safeParse({ email: 'not-an-email' }).success, false);
  assert.equal(memberCreateSchema.parse({ email: ' A@B.COM ' }).email, 'a@b.com');
  assert.equal(pageSchema.safeParse({ per_page: '500' }).success, false);
});

test('parseVideoUrl accepts YouTube/Vimeo only', () => {
  assert.deepEqual(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.video_id, 'dQw4w9WgXcQ');
  assert.equal(parseVideoUrl('https://vimeo.com/123456')?.video_platform, 'vimeo');
  assert.equal(parseVideoUrl('https://evil.com/youtube.com/watch?v=dQw4w9WgXcQ'), null);
});
