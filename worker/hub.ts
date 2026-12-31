// One Hub per user: holds that user's open connections and relays pushes to them. It decides nothing; D1 is the truth.
import { DurableObject } from 'cloudflare:workers';
import type { Presence, Push } from '../app/src/contract';
import { HttpError, type Context, type Env, type Signed } from './http';

const PROTOCOL = 'backgammon';
/** The app forgets its session when it sees this code. */
const SIGNED_OUT = [4001, 'Signed out'] as const;

/** What survives hibernation, unlike a field. `away`: connected, but the app is in the background. `since`: when it last said so. */
interface Link { userId: string; away: boolean; since: number }
const linkOf = (ws: WebSocket) => ws.deserializeAttachment() as Link;
/** The app pings every 30 seconds while it is in front. A phone that lost its network says nothing, not even goodbye. */
const FRESH_MS = 45_000;
/** What one person's devices may say in ten minutes, other than `ping`: each message wakes the object, and the plan's time awake is shared by all. */
const MAX_SAID = 100;

export class Hub extends DurableObject<Env> {
  private presence: Promise<void> = Promise.resolve();
  /** Gone after a pause long enough to hibernate, and then there is nothing to count. */
  private said = { since: 0, count: 0 };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered by the runtime, so keeping a connection alive does not wake (or bill) the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** The Worker has already checked who this is; Hubs cannot be reached any other way. */
  async fetch(req: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [req.headers.get('x-session')!]);
    const userId = req.headers.get('x-user')!;
    server.serializeAttachment({ userId, away: false, since: Date.now() } satisfies Link);
    // Signing out may have happened since the Worker checked. From here on every hangUp() finds this connection.
    await this.hangUp();
    await this.recordPresence(userId);
    return new Response(null, { status: 101, webSocket: client, headers: { 'sec-websocket-protocol': PROTOCOL } });
  }

  push(message: Push): void {
    const text = JSON.stringify(message);
    for (const ws of this.connected()) ws.send(text);
  }

  /** Ends the connections whose session is over. Looks at all of them, so that one that was missed goes the next time. */
  async hangUp(): Promise<void> {
    const open = this.connected();
    if (!open.length) return;
    const { results } = await this.env.DB.prepare('SELECT token_hash FROM sessions WHERE user_id = ?1').bind(linkOf(open[0]).userId).all<{ token_hash: string }>();
    const alive = new Set(results.map((s) => s.token_hash));
    for (const ws of open) if (!alive.has(this.ctx.getTags(ws)[0])) ws.close(...SIGNED_OUT);
  }

  /** Whether this person is looking at the app right now, on any device. */
  isPresent(): boolean {
    return this.connected().some((ws) => {
      const { away, since } = linkOf(ws);
      return !away && Date.now() - Math.max(since, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0) < FRESH_MS;
    });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const now = Date.now();
    if (now - this.said.since > 600_000) this.said = { since: now, count: 0 };
    if ((message !== 'away' && message !== 'here') || ++this.said.count > MAX_SAID) return ws.close(1008, 'Too much');
    const { userId } = linkOf(ws);
    ws.serializeAttachment({ userId, away: message === 'away', since: Date.now() } satisfies Link);
    // Each change is a write and goes to all friends. Past the limit it waits for the next one, or for the connection to close.
    if ((await this.env.VISITORS.limit({ key: `presence:${userId}` })).success) await this.recordPresence(userId);
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    ws.close(); // answers the close; the local runtime does not do so by itself, and leaves clients hanging
    await this.recordPresence(linkOf(ws).userId, ws);
  }
  async webSocketError(ws: WebSocket): Promise<void> {
    await this.recordPresence(linkOf(ws).userId, ws);
  }

  private connected = (except?: WebSocket) =>
    this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN);

  /** To friends and opponents who have the app open; everybody else reads it when they come back. */
  private async tellOthers(userId: string, presence: Presence): Promise<void> {
    const { results } = await this.env.DB.prepare(
      `SELECT id FROM users WHERE online = 1 AND id IN (
         SELECT user_b FROM friendships WHERE user_a = ?1 AND status = 'friends' UNION SELECT user_a FROM friendships WHERE user_b = ?1 AND status = 'friends'
         UNION SELECT black FROM matches WHERE white = ?1 AND status = 'active' UNION SELECT white FROM matches WHERE black = ?1 AND status = 'active')`,
    ).bind(userId).all<{ id: string }>();
    await Promise.allSettled(results.map(({ id }) => hubOf(this.env, id).push({ type: 'presence', id: userId, ...presence })));
  }

  /**
   * Writes one at a time, each looking at the connections when its turn comes: a page reload closes and opens within
   * milliseconds, and overlapping writes could leave the older answer in the database.
   */
  private recordPresence(userId: string, closing?: WebSocket): Promise<void> {
    this.presence = this.presence.then(async () => {
      const online = this.connected(closing).some((ws) => !linkOf(ws).away);
      const now = Date.now();
      const { meta } = await this.env.DB.prepare(
        'UPDATE users SET online = ?2, last_seen = CASE WHEN ?2 THEN last_seen ELSE ?3 END WHERE id = ?1 AND online <> ?2 AND deleted_at IS NULL',
      ).bind(userId, online ? 1 : 0, now).run();
      if (meta.changes) await this.tellOthers(userId, { online, lastSeen: online ? null : now });
    }).catch((e) => console.error('presence', e));
    return this.presence;
  }
}

const hubOf = (env: Env, userId: string) => env.HUB.get(env.HUB.idFromName(userId));

/** Browsers cannot set headers on a WebSocket, so the token travels as a second subprotocol. */
export const socketToken = (req: Request) => {
  const [protocol, token] = (req.headers.get('sec-websocket-protocol') ?? '').split(',').map((s) => s.trim());
  return protocol === PROTOCOL ? token : undefined;
};

export function openSocket(c: Signed, req: Request): Promise<Response> {
  if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') throw new HttpError(426, 'This address is for live connections only.');
  return hubOf(c.env, c.user.id).fetch('https://hub/', {
    headers: { upgrade: 'websocket', 'x-user': c.user.id, 'x-session': c.tokenHash },
  });
}

/** Best effort: whoever misses a push sees the change on their next read. */
export function push(c: Context, userIds: Iterable<string | null>, message: Push): void {
  for (const id of new Set(userIds)) {
    if (id) c.later(Promise.resolve(hubOf(c.env, id).push(message)).catch((e) => console.error('push', e)));
  }
}
export const nudge = (c: Context, userIds: Iterable<string | null>) => push(c, userIds, { type: 'home' });

/** After sessions of this player have ended. Tried twice, because a device that was signed out must not go on listening. */
export const hangUp = (c: Context, userId: string) => {
  const end = async () => hubOf(c.env, userId).hangUp();
  c.later(end().catch(end).catch((e) => console.error('hang up', e)));
};

export const isPresent = (c: Context, userId: string): Promise<boolean> => Promise.resolve(hubOf(c.env, userId).isPresent());
