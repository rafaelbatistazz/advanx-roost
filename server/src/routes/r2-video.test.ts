// Run: cd server && npx tsx --test src/routes/r2-video.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

// r2-video.ts imports the Supabase client, which needs these at load time (no network is used).
process.env.SUPABASE_URL ||= 'http://localhost:54321';
process.env.SUPABASE_SECRET_KEY ||= 'test-secret';
// CommonJS package: no top-level await, so the module loads inside each test.
const load = () => import('./r2-video.js');

function fakeClient(fail = false) {
  const sent: { Key?: string }[] = [];
  const send = async (command: { input: { Key?: string } }) => {
    if (fail) throw new Error('R2 down');
    sent.push(command.input);
    return {};
  };
  return { sent, client: { send } as never };
}

async function quiet<T>(fn: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = original;
  }
}

test('deletes the lesson object from R2', async () => {
  const { deleteR2LessonVideo } = await load();
  const { sent, client } = fakeClient();
  assert.equal(await deleteR2LessonVideo('lessons/g1/123-a.mp4', client), true);
  assert.equal(sent[0].Key, 'lessons/g1/123-a.mp4');
});

test('R2 failure is logged, not thrown', async () => {
  const { deleteR2LessonVideo } = await load();
  const { client } = fakeClient(true);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/g1/123-a.mp4', client)), false);
});

test('never deletes keys outside lessons/ or without R2 configured', async () => {
  const { deleteR2LessonVideo } = await load();
  const { sent, client } = fakeClient();
  assert.equal(await quiet(() => deleteR2LessonVideo('uploads/x.png', client)), false);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/../secret', client)), false);
  assert.equal(sent.length, 0);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/g1/a.mp4', null)), false);
});
