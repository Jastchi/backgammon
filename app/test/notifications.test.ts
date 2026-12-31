import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

// A browser that has an address for notifications.
const unsubscribe = mock.fn(async () => true);
const registration = { pushManager: { getSubscription: async () => ({ unsubscribe }) } };
Object.assign(globalThis, { window: { PushManager: 1, Notification: 1 }, WebSocket: class { close() {} } });
Object.defineProperty(globalThis, 'navigator', { value: { serviceWorker: { getRegistration: async () => registration, addEventListener: () => {} } } });
let online = true;
const told: string[] = [];
globalThis.fetch = (async (url: string, init: { body?: string }) => {
  if (!online) throw new Error('offline');
  if (String(url).endsWith('/signout/late')) told.push(JSON.parse(init.body!).session);
  return Response.json({});
}) as typeof fetch;

const { begin, getState, restore } = await import('../src/store.ts');
const { checkNotifications, signOut } = await import('../src/notifications.ts');
const { sha256Hex } = await import('../src/sha256.ts');
const session = { token: 't' } as Parameters<typeof begin>[0];

test('signing out without a connection stops notifications in this browser, as the server cannot be told', async () => {
  await begin(session);
  await signOut();
  assert.equal(getState().token, null);
  assert.equal(unsubscribe.mock.callCount(), 0, 'the server has done it');
  online = false;
  await begin(session);
  await signOut();
  assert.equal(getState().token, null);
  await new Promise((r) => { setImmediate(r); });
  assert.equal(unsubscribe.mock.callCount(), 1);
  // The server hears of it as soon as there is a connection again, and only once.
  assert.deepEqual(told, []);
  online = true;
  for (let i = 0; i < 2; i++) { await restore(); await new Promise((r) => { setImmediate(r); }); }
  assert.deepEqual(told, [sha256Hex('t')]);
});

test('an address made with an older key of the server is replaced', async () => {
  const key = (n: number) => new Uint8Array(65).fill(n);
  const text = (n: number) => Buffer.from(key(n)).toString('base64url');
  const kept = { options: { applicationServerKey: key(1).buffer }, unsubscribe, toJSON: () => ({ endpoint: 'old', keys: {} }) };
  const subscribe = mock.fn(async (_: object) => ({ ...kept, toJSON: () => ({ endpoint: 'new', keys: {} }) }));
  const manager = { pushManager: { getSubscription: async () => kept, subscribe } };
  Object.assign(navigator.serviceWorker, { register: async () => manager, ready: Promise.resolve(manager) });
  Object.assign(globalThis, { Notification: { permission: 'granted' } });
  await begin(session);
  const ended = unsubscribe.mock.callCount();
  Object.assign(getState(), { home: { pushKey: text(1) } });
  await checkNotifications();
  assert.equal(subscribe.mock.callCount(), 0, 'the same key');
  Object.assign(getState(), { home: { pushKey: text(2) } });
  await checkNotifications();
  assert.equal(unsubscribe.mock.callCount(), ended + 1);
  assert.deepEqual(subscribe.mock.calls[0].arguments, [{ userVisibleOnly: true, applicationServerKey: text(2) }]);
});
