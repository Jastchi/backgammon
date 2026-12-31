// Fills a running local server, whose database is empty but migrated, with people and matches to look at.
//   BASE=http://127.0.0.1:8799 npm run -s seed                            prints tokens and match codes as JSON
//   npm run -s seed -- position <CODE> '{"dice":[6,5],"phase":"move"}'    replaces parts of a match's state (see match.ts)
// Set PERSIST_TO if `wrangler dev` runs with --persist-to. The app has no way to do any of this: positions, dates and
// presence are written straight into the local database file.
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { MatchSettings, MatchView, Session } from '../app/src/contract.ts';
import { actor, type Action, type Match } from '../app/src/match.ts';
import { applyMove, checkers, expandDice, legalMoves, other, type Color, type Move, type Position } from '../app/src/rules.ts';

const BASE = process.env.BASE ?? 'http://127.0.0.1:8799';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function sql(statements: string[]) {
  const args = ['d1', 'execute', 'DB', '--local', '-c', 'wrangler.local.json', '--command', statements.join(';\n')];
  if (process.env.PERSIST_TO) args.push('--persist-to', process.env.PERSIST_TO);
  await promisify(execFile)(join(import.meta.dirname, 'node_modules/.bin/wrangler'), args, { cwd: import.meta.dirname });
}
const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;
const setState = (code: string, patch: Partial<Match>) => {
  const parts = Object.entries(patch).map(([key, value]) => `${quote(`$.${key}`)}, json(${quote(JSON.stringify(value))})`);
  return `UPDATE matches SET state = json_set(state, ${parts.join(', ')}), version = version + 1 WHERE code = ${quote(code)} AND status = 'active'`;
};

async function call<T>(token: string | null, path: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`${BASE}/api/${path}`, {
    method: 'POST', headers: { 'x-seed': '1', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body),
  });
  const data = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(`${path}: ${data.error}`);
  return data;
}
type Player = Session;
const signUp = (name: string) => call<Session>(null, 'signup', { name });

/** Any legal turn, or for a careful player the best of a few by a simple measure: points held, few blots. */
function chooseTurn(m: Match, careful: boolean): Move[] {
  let best: { moves: Move[]; value: number } | null = null;
  for (let i = 0; i < (careful ? 40 : 1); i++) {
    let pos = m.position;
    let dice = expandDice(m.dice!);
    const moves: Move[] = [];
    for (let legal = legalMoves(pos, m.turn, dice); legal.length; legal = legalMoves(pos, m.turn, dice)) {
      const move = legal[Math.floor(Math.random() * legal.length)];
      moves.push(move);
      pos = applyMove(pos, m.turn, move);
      dice = dice.toSpliced(dice.indexOf(move.die), 1);
    }
    let value = pos.bar[other(m.turn)] * 3 + pos.off[m.turn] * 4;
    for (let p = 1; p <= 24; p++) value += Math.min(0, checkers(pos, m.turn, p) - 2) * (checkers(pos, m.turn, p) === 1 ? 2 : 0) + (checkers(pos, m.turn, p) >= 2 ? 1 : 0);
    if (!best || value > best.value) best = { moves, value };
  }
  return best!.moves;
}

async function start(a: Player, b: Player, settings: MatchSettings): Promise<MatchView> {
  const { code } = await call<MatchView>(a.token, 'matches', { settings, friendId: b.me.id });
  return call<MatchView>(b.token, `matches/${code}/join`);
}
/** Plays a match to its end; `careful` usually wins. */
async function playOut(careful: Player, opponent: Player, settings: MatchSettings): Promise<string> {
  let view = await start(careful, opponent, settings);
  while (view.status === 'active') {
    const m = view.match!;
    const color: Color = actor(m) ?? (m.ready.w ? 'b' : 'w');
    const who = view[color === 'w' ? 'white' : 'black']!.id === careful.me.id ? careful : opponent;
    const action: Action = m.phase === 'ready' ? { type: 'ready' }
      : m.phase === 'double' ? { type: Math.random() < 0.7 ? 'take' : 'drop' }
      : m.phase === 'move' ? { type: 'move', moves: chooseTurn(m, who === careful) }
      : { type: Math.random() < 0.05 && m.cube.value === 1 ? 'double' : 'roll' };
    try {
      view = await call<MatchView>(who.token, `matches/${view.code}/act`, { version: view.version, action });
    } catch (e) {
      if (action.type !== 'double') throw e;
      view = await call<MatchView>(who.token, `matches/${view.code}/act`, { version: view.version, action: { type: 'roll' } });
    }
  }
  return view.code;
}

/** Positions below are written as if `me` were white; this turns the board around when they are black. */
const seenBy = (me: Color) => ({
  position: (mine: Record<number, number>, theirs: Record<number, number>): Position => {
    const pts = Array<number>(25).fill(0);
    const at = (p: string) => (me === 'w' ? +p : 25 - +p);
    const s = me === 'w' ? 1 : -1;
    for (const [p, n] of Object.entries(mine)) pts[at(p)] = n * s;
    for (const [p, n] of Object.entries(theirs)) pts[at(p)] = -n * s;
    return { pts, bar: { w: 0, b: 0 }, off: { w: 0, b: 0 } };
  },
  move: (from: number, to: number, die: number): Move => (me === 'w' ? { from, to, die } : { from: 25 - from, to: 25 - to, die }),
  score: (mine: number, theirs: number) => (me === 'w' ? { w: mine, b: theirs } : { w: theirs, b: mine }),
});

async function seed() {
  const names = ['jan', 'mara', 'theo', 'lena', 'noah', 'emil'] as const;
  const players = {} as Record<(typeof names)[number], Player>;
  for (const name of names) players[name] = await signUp(name);
  const { jan, mara, theo, lena, noah, emil } = players;
  for (const friend of [mara, theo, lena, noah]) await call(jan.token, 'friends/link', { code: friend.me.friendCode });
  await call(emil.token, 'friends', { name: 'jan' });

  const untimed = (length: MatchSettings['length']): MatchSettings => ({ length, clock: null });
  const history: [Player, Player, MatchSettings, number][] = [
    [jan, mara, untimed(5), 1], [mara, jan, untimed(3), 2], [jan, mara, untimed(1), 3], [jan, theo, untimed(3), 4],
    [theo, jan, untimed(1), 6], [jan, lena, untimed(5), 9], [jan, noah, untimed(3), 15], [lena, jan, untimed(3), 21],
  ];
  const finished: string[] = [];
  const dates: string[] = [];
  const now = Date.now();
  for (const [careful, opponent, settings, daysAgo] of history) {
    const code = await playOut(careful, opponent, settings);
    finished.push(code);
    dates.push(`UPDATE matches SET updated_at = ${now - daysAgo * DAY - 2 * HOUR} WHERE code = ${quote(code)}`);
  }

  const colorOfSam = (v: MatchView): Color => (v.white.id === jan.me.id ? 'w' : 'b');
  const yours = await start(jan, mara, untimed(7));
  const me = colorOfSam(yours);
  const them = other(me);
  const mine = seenBy(me);
  const theirs = await start(theo, jan, untimed(3));
  const me2 = colorOfSam(theirs);

  const challenge = await call<MatchView>(lena.token, 'matches', { settings: { length: 5, clock: { perMove: 60, bank: 600 } }, friendId: jan.me.id });
  const invite = await call<MatchView>(jan.token, 'matches', { settings: { length: 3, clock: { perMove: 15, bank: 300 } } });

  // The replay plays a log from the start of a game, so these last turns have to be possible there.
  await sql([
    ...dates,
    setState(yours.code, {
      phase: 'move', turn: me, dice: [6, 1], game: 4, score: mine.score(3, 2), cube: { value: 2, owner: them },
      results: [{ winner: me, points: 2, how: 'gammon' }, { winner: them, points: 2, how: 'drop' }, { winner: me, points: 1, how: 'single' }],
      position: mine.position({ 20: 2, 13: 3, 10: 1, 8: 3, 6: 4, 5: 2 }, { 1: 2, 12: 4, 16: 1, 17: 3, 19: 4, 22: 1 }),
      log: [{ by: them, type: 'turn', dice: [4, 3], moves: [mine.move(12, 16, 4), mine.move(19, 22, 3)] }],
    }),
    setState(theirs.code, {
      phase: 'roll', turn: other(me2), dice: null, game: 2, score: seenBy(me2).score(1, 0),
      results: [{ winner: me2, points: 1, how: 'single' }],
      position: seenBy(me2).position({ 8: 2, 6: 4, 5: 3, 4: 3, 3: 2, 2: 1 }, { 17: 3, 18: 2, 19: 3, 20: 3, 21: 2, 22: 2 }),
      log: [{ by: me2, type: 'turn', dice: [5, 2], moves: [seenBy(me2).move(13, 8, 5), seenBy(me2).move(8, 6, 2)] }],
    }),
    `UPDATE users SET online = 1 WHERE name_key IN ('mara', 'theo')`,
    `UPDATE users SET last_seen = ${now - 3 * HOUR} WHERE name_key = 'lena'`,
    `UPDATE users SET last_seen = ${now - 4 * DAY} WHERE name_key = 'noah'`,
    `UPDATE users SET created_at = ${now - 40 * DAY}`,
  ]);
  return {
    tokens: Object.fromEntries(names.map((n) => [n, players[n].token])),
    friendCodes: Object.fromEntries(names.map((n) => [n, players[n].me.friendCode])),
    matches: { yourMove: yours.code, theirMove: theirs.code, challenge: challenge.code, invite: invite.code, finished },
  };
}

const [command, code, patch] = process.argv.slice(2);
if (command === 'position') await sql([setState(code, JSON.parse(patch) as Partial<Match>)]);
else console.log(JSON.stringify(await seed(), null, 2));
