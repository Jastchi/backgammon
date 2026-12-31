import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

/** Runs public/sw.js with a stand-in for the browser and sends it one event. */
async function send(type: string, event: object, windows: object[] = []) {
  const did: unknown[] = [];
  const handlers: Record<string, (e: object) => void> = {};
  const self = {
    addEventListener: (name: string, handler: (e: object) => void) => { handlers[name] = handler; },
    registration: { showNotification: async (title: string, options: { body: string; tag: string; data: object }) => did.push(['show', title, options.body, options.tag]) },
    clients: { matchAll: async () => windows, openWindow: async (path: string) => did.push(['open', path]) },
  };
  runInNewContext(readFileSync(join(import.meta.dirname, '../public/sw.js'), 'utf8'), { self });
  let work: Promise<unknown> = Promise.resolve();
  handlers[type]({ ...event, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  return did;
}

test('a push is shown, under its path', async () => {
  const data = { json: () => ({ title: 'Mara', body: 'It’s your turn.', path: '/match/A' }) };
  assert.deepEqual(await send('push', { data }), [['show', 'Mara', 'It’s your turn.', '/match/A']]);
});

test('a tap leads the open app there, or opens it', async () => {
  const did: unknown[] = [];
  const notification = { close: () => did.push('closed'), data: { path: '/match/A' } };
  const open = { postMessage: (m: { path: string }) => did.push(m.path), focus: async () => did.push('focus') };
  assert.deepEqual(await send('notificationclick', { notification }, [open]), []);
  assert.deepEqual(did, ['closed', '/match/A', 'focus']);
  assert.deepEqual(await send('notificationclick', { notification }), [['open', '/match/A']]);
});
