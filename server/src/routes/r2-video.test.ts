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

const unused = async () => false;
const used = async () => true;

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
  assert.equal(await deleteR2LessonVideo('lessons/g1/123-a.mp4', 'g1', client, unused), true);
  assert.equal(sent[0].Key, 'lessons/g1/123-a.mp4');
});

test('R2 failure is logged, not thrown', async () => {
  const { deleteR2LessonVideo } = await load();
  const { client } = fakeClient(true);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/g1/123-a.mp4', 'g1', client, unused)), false);
});

test('never deletes keys outside lessons/ or without R2 configured', async () => {
  const { deleteR2LessonVideo } = await load();
  const { sent, client } = fakeClient();
  assert.equal(await quiet(() => deleteR2LessonVideo('uploads/x.png', 'g1', client, unused)), false);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/../secret', 'g1', client, unused)), false);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/g1/../g2/a.mp4', 'g1', client, unused)), false);
  assert.equal(sent.length, 0);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/g1/a.mp4', 'g1', null, unused)), false);
});

test('never deletes a file of another group', async () => {
  const { deleteR2LessonVideo } = await load();
  const { sent, client } = fakeClient();
  // Lesson of group A pointing at a group B file.
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/groupB/123-b.mp4', 'groupA', client, unused)), false);
  // Prefix trick: "g1" must not match "g10".
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/g10/123-b.mp4', 'g1', client, unused)), false);
  assert.equal(await quiet(() => deleteR2LessonVideo('lessons/g1/123-b.mp4', '', client, unused)), false);
  assert.equal(sent.length, 0);
});

test('keeps the file while another lesson still uses it (or the check fails)', async () => {
  const { deleteR2LessonVideo } = await load();
  const { sent, client } = fakeClient();
  assert.equal(await deleteR2LessonVideo('lessons/g1/123-a.mp4', 'g1', client, used), false);
  assert.equal(sent.length, 0);
});
