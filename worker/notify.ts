// Notifications for people who do not have the app in front of them. Best effort, like every push.
import type { News } from '../app/src/news';
import { HttpError, type Context, type Env, type Signed } from './http';
import { isPresent } from './hub';
import { isPushService, publicKey, send, type ServerKey, type Subscription } from './webpush';

/** Without the secret everything else works, and the app offers no notifications. */
const serverKey = (env: Env) => (env.VAPID_KEY ? JSON.parse(env.VAPID_KEY) as ServerKey : null);
export const pushKey = (env: Env) => { const key = serverKey(env); return key && publicKey(key); };

const isKey = (value: unknown, length: number): value is string => typeof value === 'string' && value.length === length && /^[\w-]+$/.test(value);

/**
 * How many devices of one account get notifications; a newer one takes the place of the oldest. An hourly run can only
 * reach 50 devices, and one account must not take them all. A device that lost its place gets it back at its next start.
 */
const MAX_DEVICES = 5;

/** Asked again at every start of the app, so an address that is known already writes nothing. */
export async function subscribe(c: Signed, body: Record<string, unknown>): Promise<{ ok: true }> {
  const { endpoint, p256dh, auth } = body;
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !isPushService(endpoint) || !isKey(p256dh, 87) || !isKey(auth, 22)) {
    throw new HttpError(400, 'Notifications do not work in this browser yet.');
  }
  await c.db.batch([
    // The device may have belonged to another session before.
    c.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1 AND token_hash <> ?2').bind(endpoint, c.tokenHash),
    c.db.prepare(
      `INSERT INTO push_subscriptions (token_hash, user_id, endpoint, p256dh, auth, created_at)
       SELECT token_hash, user_id, ?2, ?3, ?4, ?5 FROM sessions WHERE token_hash = ?1
       ON CONFLICT (token_hash) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth
       WHERE endpoint <> excluded.endpoint OR p256dh <> excluded.p256dh OR auth <> excluded.auth`,
    ).bind(c.tokenHash, endpoint, p256dh, auth, Date.now()),
    c.db.prepare(
      `DELETE FROM push_subscriptions WHERE user_id = ?1 AND token_hash NOT IN (
         SELECT token_hash FROM push_subscriptions WHERE user_id = ?1 ORDER BY created_at DESC, rowid DESC LIMIT ${MAX_DEVICES})`,
    ).bind(c.user.id),
  ]);
  return { ok: true };
}
export const dropSubscription = (c: Context, tokenHash: string) => c.db.prepare('DELETE FROM push_subscriptions WHERE token_hash = ?1').bind(tokenHash);
export async function unsubscribe(c: Signed): Promise<{ ok: true }> {
  await dropSubscription(c, c.tokenHash).run();
  return { ok: true };
}

/** What somebody can ask, take back and ask again must not ring every time. How long the next one of a kind stays silent. */
const SILENT_MS = { friend: 24 * 3_600_000, challenge: 5 * 60_000 };
interface Ask { from: string; kind: keyof typeof SILENT_MS }
/** Whether this one may ring; if so, the ones after it may not. */
async function mayRing(c: Context, to: string, { from, kind }: Ask): Promise<boolean> {
  const now = Date.now();
  const { meta } = await c.db.prepare(
    `INSERT INTO notices (sender, receiver, kind, at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (sender, receiver, kind) DO UPDATE SET at = excluded.at WHERE at <= ?5`,
  ).bind(from, to, kind, now, now - SILENT_MS[kind]).run();
  return meta.changes > 0;
}

/** One message to one device. An address that is gone is removed. */
async function ring(c: Context, key: ServerKey, to: Subscription, news: News): Promise<void> {
  try {
    if (await send(to, JSON.stringify(news), key, c.origin) === 'gone') await c.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(to.endpoint).run();
  } catch (e) { console.error('notify', e); }
}

/** Tells `userId` on all their devices, unless they are looking at the app: it shows the same news itself. `ask`: see mayRing. */
export function notify(c: Context, userId: string | null, news: News | null, ask?: Ask): void {
  const key = serverKey(c.env);
  if (!userId || !news || !key) return;
  const tell = async () => {
    const { results } = await c.db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?1').bind(userId).all<Subscription>();
    if (!results.length || await isPresent(c, userId)) return;
    if (ask && !(await mayRing(c, userId, ask))) return;
    await Promise.all(results.map((to) => ring(c, key, to, news)));
  };
  c.later(tell().catch((e) => console.error('notify', e)));
}

/** The free plan's calls to other servers per run. */
const MAX_SENT = 50;
/**
 * Tells many people at once, as far as one run can. Everybody hears one thing on their newest device before anybody
 * hears a second one or on a second device, so nobody can take up a run by having many devices and matches.
 */
export async function notifyAll(c: Context, all: Map<string, News[]>): Promise<void> {
  const key = serverKey(c.env);
  if (!key || !all.size) return;
  const { results } = await c.db.prepare(
    `SELECT user_id, endpoint, p256dh, auth, row_number() OVER (PARTITION BY user_id ORDER BY created_at DESC, rowid DESC) - 1 AS nth
     FROM push_subscriptions WHERE user_id IN (SELECT value FROM json_each(?1)) ORDER BY random()`, // so that a full run does not always leave out the same people
  ).bind(JSON.stringify([...all.keys()])).all<Subscription & { user_id: string; nth: number }>();
  const reachable = [...new Set(results.map((d) => d.user_id))];
  const present = new Set((await Promise.all(reachable.map(async (id) => ((await isPresent(c, id).catch(() => false)) ? id : null)))).filter(Boolean));
  const queue = results.filter((d) => !present.has(d.user_id))
    .flatMap((to) => all.get(to.user_id)!.map((news, i) => ({ to, news, turn: to.nth + i })))
    .sort((a, b) => a.turn - b.turn);
  await Promise.all(queue.slice(0, MAX_SENT).map(({ to, news }) => ring(c, key, to, news)));
}
