// How often somebody may ask. The free plan is shared by everybody, so nobody may use it up.
import { HttpError, type Context, type Signed } from './http';
import { visitor } from './visitor';

/** Counts one request against `key`, and refuses once there are more than VISITORS allows. */
export async function limit(c: Context, key: string): Promise<void> {
  const { success } = await c.env.VISITORS.limit({ key });
  if (!success) throw new HttpError(429, 'Too many tries. Wait a minute, then try again.');
}

/** Looking up codes has a limit of its own, or trying them all would cost nothing. */
const looker = (req: Request) => `look:${visitor(req.headers.get('cf-connecting-ip'))}`;

/**
 * How often one player may write. Playing gets 20 per 10 seconds, because a quick turn is several requests; the rest
 * is 20 a minute. Without this one account could use up the free plan's writes for everybody in minutes.
 */
const often = (what: string, userId: string) => `${what}:${userId}:${Math.floor(Date.now() / 10_000)}`;
/** What takes an account back counts for each session alone, or a stolen one could use up the owner's tries. */
const TAKING_BACK = new Set(['POST /api/signout/others', 'POST /api/signin-code', 'POST /api/proof', 'POST /api/passkeys/:x/removal', 'POST /api/passkeys/:x/remove', 'POST /api/me/delete']);
const pace = ({ user, tokenHash }: Signed, key: string) =>
  (TAKING_BACK.has(key) ? `back:${tokenHash}` : key === 'POST /api/matches/:x/act' ? often('act', user.id) : `write:${user.id}`);
/** These read every match somebody has finished, and the plan's reads per day are shared by all. */
const HEAVY = new Set(['GET /api/home', 'GET /api/people/:x/matches']);

/** Of the 20 a minute, one new account takes this many: each brings limits of its own for everything that follows. */
const SIGN_UP_COST = 4;
export async function limitSignUp(c: Context, req: Request): Promise<void> {
  const address = req.headers.get('cf-connecting-ip');
  for (let i = 0; i < SIGN_UP_COST; i++) await limit(c, `signup:${visitor(address)}`);
  if (address?.includes(':')) await limit(c, `signup:${visitor(address, 3)}`); // four times as much for a whole network
}

/** `key`: the route, as in index.ts; none for a link page. */
export async function limitPublic(c: Context, req: Request, key?: string): Promise<void> {
  // Any site can make a browser send a form to a link page. That must not use up the tries for signing in.
  if (key === undefined || req.method !== 'POST') return limit(c, looker(req));
  const address = req.headers.get('cf-connecting-ip');
  await limit(c, visitor(address));
  // Six times as much for a whole network, which can be many people.
  if (address?.includes(':')) await limit(c, often('network', visitor(address, 3)));
}
/** Reads that tell whether a match code exists. */
const TRIES_CODES = new Set(['GET /api/matches/:x', 'GET /api/matches/:x/games']);
/** After a code that does not exist or is not theirs. Reading one's own matches stays free. */
export async function limitMiss(c: Signed, key: string): Promise<void> {
  if (TRIES_CODES.has(key)) await limit(c, `miss:${c.user.id}`);
}

/** `key`: the route, as in index.ts. */
export async function limitSigned(c: Signed, key: string): Promise<void> {
  // Signing out always works: the app forgets the session whatever the answer, and it must not live on here.
  if (key.startsWith('POST ') && key !== 'POST /api/signout') await limit(c, pace(c, key));
  if (HEAVY.has(key)) await limit(c, often('read', c.user.id));
}
