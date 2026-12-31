// The Worker as deployed, except that a request with an `x-slow-writes` header waits before each write. Requests sent
// together have then all read before any of them writes, so the race tests hit the guards every time. A connection asked
// for with that header reaches its Hub late as well.
import worker from '../index';
import type { Push } from '../../app/src/contract';
import type { Env } from '../http';
import { unlimited } from '../unlimited';

export { Hub } from '../index';

/** In ms, see `HOLD_MS` in server.mts. */
let delay = 0;
const late = <A extends unknown[], R>(run: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
  await new Promise((r) => setTimeout(r, delay));
  return run(...args);
};

function slowed(db: D1Database): D1Database {
  const statement = (s: D1PreparedStatement): D1PreparedStatement => new Proxy(s, {
    get(target, key) {
      if (key === 'bind') return (...values: unknown[]) => statement(target.bind(...values));
      if (key === 'run') return late(() => target.run());
      if (key === 'inner') return target;
      const value = Reflect.get(target, key) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const inner = (s: D1PreparedStatement) => (s as unknown as { inner: D1PreparedStatement }).inner;
  return {
    prepare: (sql: string) => statement(db.prepare(sql)),
    batch: late((statements: D1PreparedStatement[]) => db.batch(statements.map(inner))),
  } as unknown as D1Database;
}

function slowedHub(hubs: Env['HUB']): Env['HUB'] {
  const get = (id: DurableObjectId) => {
    const hub = hubs.get(id);
    return { fetch: late((url: string, init: RequestInit) => hub.fetch(url, init)), push: (m: Push) => hub.push(m), hangUp: () => hub.hangUp(), isPresent: () => hub.isPresent() };
  };
  return { idFromName: (name: string) => hubs.idFromName(name), get } as unknown as Env['HUB'];
}

/** Notifications go to the test instead of Google. The path stays, so the test knows which device it was for. */
const online = globalThis.fetch;
let sink = '';
globalThis.fetch = ((to: RequestInfo, init?: RequestInit) => {
  const url = new URL(typeof to === 'string' ? to : to.url);
  return online(url.hostname === 'fcm.googleapis.com' ? `${sink}${url.pathname}` : to, init);
}) as typeof fetch;

export default {
  fetch: (req: Request, env: Env & { PUSH_SINK: string; HOLD_MS: string }, ctx: ExecutionContext) => {
    sink = env.PUSH_SINK;
    delay = Number(env.HOLD_MS);
    return worker.fetch(req, {
      VAPID_KEY: env.VAPID_KEY,
      ORIGIN: env.ORIGIN,
      ASSETS: env.ASSETS,
      ...(req.headers.has('x-slow-writes') ? { HUB: slowedHub(env.HUB), DB: slowed(env.DB) } : { HUB: env.HUB, DB: env.DB }),
      // Tests sign up far more people than one address may; only a request with this header meets the limit.
      VISITORS: req.headers.has('x-limited') ? env.VISITORS : unlimited,
    }, ctx);
  },
  scheduled: (controller: ScheduledController, env: Env & { PUSH_SINK: string }, ctx: ExecutionContext) => {
    sink = env.PUSH_SINK;
    return worker.scheduled(controller, env, ctx);
  },
};
