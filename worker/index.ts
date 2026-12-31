// Routes. /api/, /j/ and /add/ come here first (run_worker_first); other paths are served as static files.
import { deleteAccount, newSignInCode, signUp } from './accounts';
import { forgetChallenges } from './challenges';
import { acceptFriend, addByLink, findPerson, newFriendCode, removeFriend, requestFriend } from './friends';
import { home } from './home';
import { HttpError, json, readBody, type Context, type Env, type Signed } from './http';
import { openSocket, socketToken } from './hub';
import { closeMatch, createInvite, joinMatch, previewInvite, requestRematch } from './invites';
import { limit, limitMiss, limitPublic, limitSigned, limitSignUp } from './limits';
import { getMatch, history, playAction, playedGames } from './matches';
import { subscribe, unsubscribe } from './notify';
import { addPasskey, listPasskeys, passkeyOptions, removePasskey, signInOptions, signInWithPasskey } from './passkeys';
import { linkPage } from './previews';
import { proofOptions } from './proof';
import { remind } from './reminders';
import { authenticate, signIn, signOut, signOutLate, signOutOthers } from './sessions';

export { Hub } from './hub';

type Body = Record<string, unknown>;
/** `:x` in a path is handed to the handler as `param`. */
const PUBLIC: Record<string, (c: Context, param: string, body: Body, req: Request) => Promise<unknown>> = {
  'POST /api/signup': (c, _, body, req) => signUp(c, body, () => limitSignUp(c, req)),
  'POST /api/signin': (c, _, body) => signIn(c, body),
  'POST /api/signin/options': (c) => signInOptions(c),
  'POST /api/signin/passkey': (c, _, body) => signInWithPasskey(c, body),
  'POST /api/signout/late': (c, _, body) => signOutLate(c, body),
  'GET /api/invites/:x': (c, code) => previewInvite(c, code),
  'GET /api/people/:x': (c, friendCode) => findPerson(c, friendCode),
};
const SIGNED_IN: Record<string, (c: Signed, param: string, body: Body) => Promise<unknown>> = {
  'POST /api/signin-code': (c, _, body) => newSignInCode(c, body),
  'POST /api/push': (c, _, body) => subscribe(c, body),
  'POST /api/push/off': (c) => unsubscribe(c),
  'POST /api/passkeys': (c, _, body) => addPasskey(c, body),
  'POST /api/passkeys/options': (c) => passkeyOptions(c),
  'GET /api/passkeys': (c) => listPasskeys(c),
  'POST /api/proof': (c) => proofOptions(c, null),
  'POST /api/passkeys/:x/removal': (c, id) => proofOptions(c, id),
  'POST /api/passkeys/:x/remove': (c, id, body) => removePasskey(c, id, body),
  'POST /api/signout': (c) => signOut(c),
  'POST /api/signout/others': (c) => signOutOthers(c),
  'POST /api/me/delete': (c, _, body) => deleteAccount(c, body),
  'GET /api/home': (c) => home(c),
  'POST /api/matches': (c, _, body) => createInvite(c, body),
  'GET /api/matches/:x': (c, code) => getMatch(c, code),
  'GET /api/matches/:x/games': (c, code) => playedGames(c, code),
  'POST /api/matches/:x/join': (c, code, body) => joinMatch(c, code, body),
  'POST /api/matches/:x/decline': (c, code) => closeMatch(c, code, 'decline'),
  'POST /api/matches/:x/cancel': (c, code) => closeMatch(c, code, 'cancel'),
  'POST /api/matches/:x/rematch': (c, code, body) => requestRematch(c, code, body),
  'POST /api/matches/:x/act': (c, code, body) => playAction(c, code, body),
  'GET /api/people/:x/matches': (c, id) => history(c, id),
  'POST /api/friend-code': (c) => newFriendCode(c),
  'POST /api/friends': (c, _, body) => requestFriend(c, body),
  'POST /api/friends/link': (c, _, body) => addByLink(c, body),
  'POST /api/friends/:x/accept': (c, id) => acceptFriend(c, id),
  'POST /api/friends/:x/remove': (c, id) => removeFriend(c, id),
};

async function respond(req: Request, c: Context): Promise<Response> {
  const { pathname } = new URL(req.url);
  // Only the app's own pages and the phone apps, which send no such header, have business here. Refused before anything
  // is counted, or a page of somebody else could use up a visitor's tries for signing in.
  if (req.headers.get('sec-fetch-site') === 'cross-site') throw new HttpError(403, 'Open the app itself to do this.');
  if (pathname === '/api/socket') {
    const signed = await authenticate(c, socketToken(req));
    await limit(c, `socket:${signed.user.id}`);
    return openSocket(signed, req);
  }

  const [, api, area, param = '', verb] = pathname.split('/');
  const exact = `${req.method} ${pathname}`;
  const pattern = `${req.method} /${api}/${area}/:x${verb === undefined ? '' : `/${verb}`}`;
  const key = exact in PUBLIC || exact in SIGNED_IN ? exact : pattern;
  const isPublic = Object.hasOwn(PUBLIC, key);
  if (!isPublic && !Object.hasOwn(SIGNED_IN, key)) throw new HttpError(404, 'There is nothing here.');

  if (isPublic) await limitPublic(c, req, key);
  // Before asking who it is: a body sent slowly must not carry an answer past the end of its session.
  const body = req.method === 'POST' ? await readBody(req) : {};
  const signed = isPublic ? null : await authenticate(c, req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]);
  if (signed) await limitSigned(signed, key);
  if (!signed) return json(await PUBLIC[key](c, param, body, req));
  try {
    return json(await SIGNED_IN[key](signed, param, body));
  } catch (e) {
    if (e instanceof HttpError && (e.status === 403 || e.status === 404)) await limitMiss(signed, key);
    throw e;
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { origin, pathname } = new URL(req.url);
    const c: Context = { env, db: env.DB, origin, later: (work) => ctx.waitUntil(work) };
    try {
      return await (pathname.startsWith('/api/') ? respond(req, c) : linkPage(req, c));
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  },
  /** Every hour, see `triggers` in the wrangler config. */
  async scheduled({ scheduledTime }: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const c: Context = { env, db: env.DB, origin: env.ORIGIN, later: (work) => ctx.waitUntil(work) };
    c.later(forgetChallenges(c).catch((e) => console.error('challenges', e)));
    await remind(c, scheduledTime);
  },
};
