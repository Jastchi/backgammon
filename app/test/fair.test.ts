import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { MatchSettings } from '../src/contract.ts';
import { agreed, anchorOf, checkPrompt, firstPin, linkAt, lostTooSoon, METHOD, noteRefused, noteSent, noteTime, ownProblem, paced, prepare, replay, sameEnd, stamp, typedSeed, verify, type Claim, type MatchEvent, type Pin, type Roll, Tampered, tidy } from '../src/fair.ts';
import { act as matchAct, actor, canTakeOff, expire, leavesTurn, sameWait, type Action, type Match } from '../src/match.ts';
import { expandDice, legalMoves, applyMove, type Color, type Move } from '../src/rules.ts';
import { reminder } from '../src/news.ts';
import { sha256Hex } from '../src/sha256.ts';

const none = () => { throw new Error('no random numbers'); };
const seeds: Record<Color, string> = { w: 'a'.repeat(64), b: 'b'.repeat(64) };
const anchors = { w: anchorOf(seeds.w), b: anchorOf(seeds.b) };

/** A server that only appends, and two phones that check before they send. */
function table(settings: MatchSettings) {
  const claim: Claim = { settings, anchors, events: [] };
  const pins: Record<Color, Pin> = { w: firstPin(claim), b: firstPin(claim) };
  let at = 1;
  const state = () => replay(settings, anchors, claim.events);
  const send = (by: Color, action: Action) => {
    const { match, pin } = verify(pins[by], claim, by);
    const next = prepare(pin, match, by, seeds[by], action, ++at);
    pins[by] = next.pin;
    claim.events.push({ by, action: tidy(next.action), at });
    return next.action;
  };
  /** Both phones answer whatever waits for a number. */
  const settle = () => { for (let m = state(); m.phase === 'dice'; m = state()) send(actor(m)!, { type: 'link' }); return state(); };
  return { claim, pins, state, send, settle };
}

function turn(m: Match): Action {
  if (m.phase === 'roll') return { type: 'roll' };
  if (m.phase === 'double') return { type: 'take' };
  let { position } = m;
  const dice = expandDice(m.dice!);
  const moves: Move[] = [];
  // Greedy, but the longest way through: try each first move until none is left.
  const best = (pos: typeof position, left: number[]): Move[] => {
    let found: Move[] = [];
    for (const move of legalMoves(pos, m.turn, left)) {
      const rest = [...left];
      rest.splice(rest.indexOf(move.die), 1);
      const line = [move, ...best(applyMove(pos, m.turn, move), rest)];
      if (line.length > found.length) found = line;
      if (found.length === left.length) break;
    }
    return found;
  };
  moves.push(...best(position, dice));
  return { type: 'move', moves };
}

function play(settings: MatchSettings) {
  const t = table(settings);
  if (settings.clock) { t.send('w', { type: 'ready' }); t.send('b', { type: 'ready' }); }
  for (let i = 0; i < 2000; i++) {
    let m = t.settle();
    if (m.phase === 'over') return t;
    if (m.phase === 'ready') { t.send('w', { type: 'ready' }); t.send('b', { type: 'ready' }); continue; }
    t.send(actor(m)!, turn(m));
  }
  throw new Error('the match did not end');
}

test('two phones play whole matches, timed and untimed, and every roll can be worked out again', () => {
  for (const settings of [{ length: 3, clock: null, fair: true }, { length: 1, clock: { perMove: 60, bank: 60 }, fair: true }] as MatchSettings[]) {
    const t = play(settings);
    const rolls: Roll[] = [];
    assert.equal(replay(settings, anchors, t.claim.events, (r) => rolls.push(r)).phase, 'over');
    assert.ok(rolls.length > 10);
    const before: Record<Color, string> = { ...anchors };
    rolls.forEach((r, i) => {
      assert.equal(r.index, i);
      for (const c of ['w', 'b'] as const) assert.equal(createHash('sha256').update(r.links[c]).digest('hex'), before[c]);
      Object.assign(before, r.links);
    });
    for (const c of ['w', 'b'] as const) assert.equal(verify(t.pins[c], t.claim, c).match.phase, 'over');
    assert.match(checkPrompt('ABC', t.claim), new RegExp(rolls.at(-1)!.links.w));
  }
});

test('a phone stops when the server changes the story', () => {
  const t = table({ length: 3, clock: null, fair: true });
  t.settle();
  let m = t.state();
  t.send(actor(m)!, turn(m));
  m = t.settle();
  const me = actor(m)!;
  const them: Color = me === 'w' ? 'b' : 'w';
  assert.equal(m.phase, 'roll');
  t.send(me, { type: 'roll' });
  const after = t.claim.events;
  const lie = (events: MatchEvent[]) => assert.throws(() => verify(t.pins[me], { ...t.claim, events }, me), Tampered);
  lie(after.slice(0, -2)); // rolled back
  // It drops my roll and shows me doubling instead, after it has seen my number.
  lie([...after.slice(0, -1), { by: me, action: { type: 'double' }, at: 99 }]);
  // It drops my roll and gives up the game for the other one, who has seen it.
  lie([...after.slice(0, -1), { by: them, action: { type: 'resign', scope: 'game' }, at: 99 }]);
  // It moves for me.
  lie([...after, { by: me, action: { type: 'resign', scope: 'game' }, at: 99 }]);
  // A clock entry that decides nothing must not hide what is behind it.
  const wait = [{ by: null, action: { type: 'expire' as const }, at: 99 }, { by: them, action: { type: 'resign' as const, scope: 'game' as const }, at: 99 }];
  lie([...after.slice(0, -1), ...wait]);
  // Actions under a name that is neither player's, which no phone would miss as its own.
  const nobody = 'x' as Color;
  lie([...after, { by: nobody, action: { type: 'resign', scope: 'match' }, at: 99 }]);
  lie([...after, { by: them, action: { type: 'offerDraw' }, at: 99 }, { by: nobody, action: { type: 'acceptDraw' }, at: 99 }]);
  // There is no win for waiting: a record that holds one does not check out.
  for (const by of [me, them]) lie([...after.slice(0, -1), { by, action: { type: 'claim' } as unknown as MatchEvent['action'], at: 99 + 8 * 24 * 3600_000 }]);
  assert.throws(() => verify(t.pins[me], { ...t.claim, anchors: { ...anchors, [them]: anchorOf('c'.repeat(64)) } }, me), Tampered);
  // And this phone itself will not double once it has shown a number for this roll.
  const { match, pin } = verify(t.pins[me], t.claim, me);
  assert.throws(() => prepare(pin, { ...match, phase: 'roll' }, me, seeds[me], { type: 'double' }, 100), /already rolled/);
  // A lost request is sent again as it was.
  const early = { ...t.claim, events: after.slice(0, -1) };
  // The other cannot give up the game while my number is on its way, so an honest one never crosses it.
  assert.throws(() => replay(early.settings, anchors, [...early.events, { by: them, action: { type: 'resign', scope: 'game' }, at: 99 }]), /only on your turn/);
  // And after a number that got lost I may give up the game myself, without an alarm on my own phone.
  const gaveUp = prepare(t.pins[me], verify(t.pins[me], early, me).match, me, seeds[me], { type: 'resign', scope: 'game' }, 100);
  // One prepared before the number is not this phone's word on it: the server may have held it back.
  const held = { ...t.pins[me], sent: [...t.pins[me].sent, JSON.stringify({ type: 'resign', scope: 'game' })] };
  assert.throws(() => verify(held, { ...early, events: [...early.events, { by: me, action: { type: 'resign', scope: 'game' }, at: 100 }] }, me), Tampered);
  assert.doesNotThrow(() => verify(gaveUp.pin, { ...early, events: [...early.events, { by: me, action: gaveUp.action, at: 100 }] }, me));
  const again = prepare({ ...t.pins[me] }, verify(t.pins[me], early, me).match, me, seeds[me], { type: 'roll' }, 100);
  assert.equal(again.action.link, (after.at(-1)!.action as Action).link);
});

test('what the server adds to an action changes nothing in the match a phone works out', () => {
  const t = table({ length: 3, clock: null, fair: true });
  let m = t.settle();
  const me = actor(m)!;
  t.send(me, turn(m));
  const last = t.claim.events.length - 1;
  const { action } = t.claim.events[last];
  // Not `true`, so it is not kept as part of the action; the rules would have taken it for one.
  t.claim.events[last] = { ...t.claim.events[last], action: { ...action, waive: 1 } as unknown as Action };
  m = verify(t.pins[me], t.claim, me).match;
  assert.ok(!m.fair!.waived[me], 'nobody gave up doubling');
});

test('a draw: offered once, answered by the other, and no false alarm on the way', () => {
  const t = table({ length: 3, clock: { perMove: 60, bank: 60 }, fair: true });
  t.send('w', { type: 'ready' });
  t.send('b', { type: 'ready' });
  const me = actor(t.settle())!;
  t.send(me, turn(t.state()));
  t.settle();
  // Their offer arrives after my phone showed a number, before the number is in the record.
  const before = t.claim.events.length;
  const roller = t.state().turn;
  const asker: Color = roller === 'w' ? 'b' : 'w';
  assert.equal(t.state().phase, 'roll');
  t.send(roller, { type: 'roll' });
  t.claim.events.splice(before, 0, { by: asker, action: { type: 'offerDraw' }, at: t.claim.events.at(-1)!.at });
  assert.doesNotThrow(() => verify(t.pins[roller], t.claim, roller));

  const m = t.state();
  assert.equal(m.draw![asker], 'offered');
  const act = (by: Color, type: 'offerDraw' | 'acceptDraw' | 'declineDraw') =>
    replay(t.claim.settings, anchors, [...t.claim.events, { by, action: { type }, at: t.claim.events.at(-1)!.at }]);
  assert.throws(() => act(asker, 'acceptDraw'), /no draw to answer/);
  assert.throws(() => act(asker, 'offerDraw'), /already offered/);
  assert.equal(act(roller, 'declineDraw').draw![asker], 'declined');
  const drawn = act(roller, 'acceptDraw');
  assert.deepEqual([drawn.phase, drawn.winner, drawn.results.length, drawn.time!.startedAt], ['over', null, 0, null]);
  assert.deepEqual(drawn.score, m.score);
  // The one who offered plays on: the offer is gone and cannot be kept for a bad roll.
  const played = matchAct({ ...m, phase: 'roll', turn: asker, draw: { [asker]: 'offered' } }, asker, { type: 'double' }, 1, none);
  assert.equal(played.draw![asker], 'declined');
  assert.throws(() => matchAct(played, roller, { type: 'acceptDraw' }, 2, none), /no draw to answer/);
});

test('taking off for you: both phones can work it out again, and asking for it crosses a number without an alarm', () => {
  let played = 0;
  for (let round = 0; round < 6; round++) {
    const t = table({ length: 1, clock: null, fair: true });
    // Another list each time, or every round would be the same game.
    const own = { w: `${round}`.repeat(64), b: 'c'.repeat(64) };
    const claim: Claim = { ...t.claim, anchors: { w: anchorOf(own.w), b: anchorOf(own.b) } };
    const pins = { w: firstPin(claim), b: firstPin(claim) };
    const now = () => replay(claim.settings, claim.anchors, claim.events);
    let at = 1;
    const send = (by: Color, action: Action) => {
      const checked = verify(pins[by], claim, by);
      const next = prepare(checked.pin, checked.match, by, own[by], action, ++at);
      pins[by] = next.pin;
      claim.events.push({ by, action: tidy(next.action), at });
    };
    for (let m = now(); m.phase !== 'over'; m = now()) {
      const wish = (['w', 'b'] as const).find((c) => !m.takingOff?.[c] && canTakeOff(m, c));
      if (wish) {
        const mover = actor(m)!;
        if (mover !== wish) {
          // The mover's number is out before the wish arrives, and is recorded after it.
          const before = claim.events.length;
          send(mover, m.phase === 'dice' ? { type: 'link' } : turn(m));
          claim.events.splice(before, 0, { by: wish, action: { type: 'takeOff', on: true }, at });
          pins[wish].sent.push(JSON.stringify({ type: 'takeOff', on: true }));
          assert.doesNotThrow(() => verify(pins[mover], { ...claim, events: claim.events.slice(0, before + 1) }, mover));
        } else send(wish, { type: 'takeOff', on: true });
      } else send(actor(m)!, m.phase === 'dice' ? { type: 'link' } : turn(m));
    }
    for (const c of ['w', 'b'] as const) assert.equal(verify(pins[c], claim, c).match.phase, 'over');
    const rolls: Roll[] = [];
    const end = replay(claim.settings, claim.anchors, claim.events, (r) => rolls.push(r));
    assert.deepEqual(end.log.map((e) => e.type === 'turn' && e.dice), rolls.map((r) => r.dice).slice(-end.log.length), 'every roll is listed with its dice');
    played += end.log.length - claim.events.filter((e) => e.action.type === 'move').length;
  }
  assert.ok(played > 10, 'many turns were played without being sent');
});

test('only the action itself is kept, in the order phones have noted it in', () => {
  const junk = 'x'.repeat(9000) as never;
  const kept = (action: object) => JSON.stringify(tidy({ junk, ...action } as never));
  assert.equal(kept({ type: 'move', scope: junk, moves: [{ junk, die: 3, to: 4, from: 1 }], waive: true, link: 'l' }), '{"type":"move","moves":[{"from":1,"to":4,"die":3}],"waive":true,"link":"l"}');
  assert.equal(kept({ type: 'move', moves: [null], waive: junk }), '{"type":"move","moves":[{}]}');
  assert.equal(kept({ type: 'move', moves: junk }), '{"type":"move","moves":[]}');
  assert.equal(kept({ type: 'takeOff', on: junk, moves: junk }), '{"type":"takeOff","on":false}');
  assert.equal(kept({ type: 'resign', scope: 'match', on: true }), '{"type":"resign","scope":"match"}');
  assert.equal(kept({ type: 'link', moves: junk, waive: true, link: 'l' }), '{"type":"link","link":"l"}');
});

test('an ending has to follow from the record', () => {
  const t = table({ length: 3, clock: null, fair: true });
  const m = t.settle();
  const me = actor(m)!;
  t.send(me, turn(m));
  const next = t.settle();
  t.send(actor(next)!, turn(next)); // presses Roll: now the other number is awaited
  const waiting = t.state();
  assert.equal(waiting.phase, 'dice');
  const ended = matchAct(waiting, me, { type: 'resign', scope: 'match' }, 2, none);
  assert.ok(sameEnd(ended, ended));
  // The server says it is over while the record says it is not.
  assert.ok(!sameEnd(waiting, ended));
  // A resignation in my name that this phone never sent.
  const forged = [...t.claim.events, { by: me, action: { type: 'resign' as const, scope: 'match' as const }, at: 99 }];
  assert.throws(() => verify(t.pins[me], { ...t.claim, events: forged }, me), Tampered);
});

test('a made-up number is refused, and one game cannot be given up to dodge a roll', () => {
  const t = table({ length: 3, clock: null, fair: true });
  const who = actor(t.state())!;
  assert.equal(who, 'b');
  assert.throws(() => replay(t.claim.settings, anchors, [{ by: 'b', action: { type: 'link', link: '0'.repeat(64) }, at: 1 }]), /does not fit/);
  assert.throws(() => replay(t.claim.settings, anchors, [{ by: 'b', action: { type: 'link', link: linkAt(seeds.b, 1) }, at: 1 }]), /does not fit/);
  assert.throws(() => t.send('w', { type: 'resign', scope: 'game' }), /resign the match/);
});

test('giving up doubling on the next turn saves the wait', () => {
  const t = table({ length: 3, clock: null, fair: true });
  let m = t.settle();
  const me = actor(m)!;
  t.send(me, { ...(turn(m) as Extract<Action, { type: 'move' }>), waive: true });
  m = t.settle();
  // The other one is asked, as before.
  const them = actor(m)!;
  assert.deepEqual([m.phase, them === me], ['roll', false]);
  t.send(them, { type: 'roll' });
  t.send(them, turn(t.settle()));
  m = t.state();
  // No question for me: the other one's number came with their move, and this phone answers by itself.
  assert.equal(m.phase, 'dice');
  assert.equal(m.turn, me);
  assert.ok(m.fair!.sent[them]);
  assert.equal(actor(m), me);
});

test('a wait for a number has at least a minute on the clock', () => {
  const t = table({ length: 1, clock: { perMove: 5, bank: 0 }, fair: true });
  t.send('w', { type: 'ready' });
  t.send('b', { type: 'ready' });
  const m = replay(t.claim.settings, anchors, t.claim.events.map((e) => ({ ...e, action: { type: e.action.type } as Action })));
  assert.equal(expire(m, m.time!.startedAt! + 59_000, none), m);
  assert.equal(expire(m, m.time!.startedAt! + 70_000, none).phase, 'over');
});

test('own SHA-256 agrees with the standard one, and the published method is the one in the code', () => {
  for (const text of ['', 'a', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), `${anchors.w}:${anchors.b}:12:3.4.0.1`]) {
    assert.equal(sha256Hex(text), createHash('sha256').update(text).digest('hex'));
  }
  assert.ok(readFileSync(new URL('../public/fair-dice.txt', import.meta.url).pathname, 'utf8').includes(METHOD));
});

test('a typed secret can be worked out by anyone with SHA-256, and is new at every time', () => {
  const made = stamp(new Date(2026, 11, 8, 7, 5, 9));
  assert.equal(made, '2026-12-08 07:05:09');
  const text = 'über zwanzig Zeichen 🎲 lang';
  assert.equal(typedSeed(`  ${text} `, made), createHash('sha256').update(`${text} ${made}`, 'utf8').digest('hex'));
  assert.notEqual(typedSeed(text, made), typedSeed(text, '2026-12-08 07:05:10'));
  assert.throws(() => typedSeed('too short', made), /more characters/);
  assert.throws(() => typedSeed('ab'.repeat(20), made), /different characters/);
  assert.equal(typedSeed(text.normalize('NFD'), made), typedSeed(text, made));
  for (const easy of ['12345678901234567890', 'abcdefghijklmnopqrstuvwxyz', 'qwertzuiopasdfghjklyxcvbnm', '31.12.2026, 31.12.2026, x7', 'password password 1234', 'aaaaaaaaaaaaaaabcdefghi', 'Backgammon 9876543210']) {
    assert.match(ownProblem(easy)!, /easy to guess/, easy);
  }
  for (const good of ['k7#Lq0zPw2!vRt9xBn4m', 'purple tractor eats 9 clouds', 'über zwanzig Zeichen 🎲 lang']) assert.equal(ownProblem(good), null, good);
});

test('time that has not passed on this phone is noticed, however wrong its clock is, and only a loss on time counts', () => {
  const event = (by: Color | null, type: string, at: number) => ({ by, action: { type }, at }) as MatchEvent;
  const claim = (...events: MatchEvent[]) => ({ settings: { length: 1, clock: { perMove: 30, bank: 0 }, fair: true }, anchors, events }) as Claim;
  const pin = noteTime(firstPin(claim()), 1, 5_000);
  assert.equal(noteTime(pin, 7, 9_000), pin, 'the first one stays');
  const lost = claim(event('b', 'ready', 0), event('w', 'ready', 1_000_000), event(null, 'expire', 1_035_000));
  assert.equal(paced(pin, lost, 'w', 40_000).ahead, undefined);
  assert.equal(paced(pin, lost, 'w', 31_000).ahead, undefined, 'a little is only the way there and back');
  const early = paced(pin, lost, 'w', 20_000);
  assert.ok(lostTooSoon(early, lost, 'w', 'b'));
  assert.ok(lostTooSoon(paced(early, lost, 'w', 9_000_000), lost, 'w', 'b'), 'not forgotten later');
  assert.ok(!lostTooSoon(early, lost, 'w', 'w'));
  assert.ok(!lostTooSoon(early, claim(...lost.events, event('w', 'resign', 1_036_000)), 'w', 'b'));
  assert.equal(paced(firstPin(claim()), lost, 'w', 0).ahead, undefined, 'nothing sent from here');
});

test('a take that got lost does not stand in the way of dropping', () => {
  const t = table({ length: 3, clock: null, fair: true });
  let m = t.settle();
  t.send(actor(m)!, turn(m));
  m = t.settle();
  t.send(actor(m)!, { type: 'double' });
  const me = actor(t.state())!;
  const early = t.claim;
  const at = (action: Parameters<typeof prepare>[4], before = t.pins[me]) => {
    const { match, pin } = verify(before, early, me);
    return prepare(pin, match, me, seeds[me], action, 100);
  };
  const take = at({ type: 'take' });
  assert.ok('link' in take.action);
  const drop = at({ type: 'drop' }, take.pin);
  assert.doesNotThrow(() => verify(drop.pin, { ...early, events: [...early.events, { by: me, action: drop.action, at: 100 }] }, me));
});

test('reminders: a number begins a new wait only for a player who was not waited for', () => {
  const t = table({ length: 1, clock: null, fair: true });
  const asked = (m: Match) => (['w', 'b'] as const).map((c) => reminder(m, c, 'Mara', 'A', 1)?.body ?? null);
  const seen = { same: 0, other: 0 };
  for (let before = t.state(); before.phase !== 'over' && before.log.length < 12;) {
    const who = actor(before)!;
    if (before.phase === 'dice' && before.turn !== who) assert.equal(asked(before)[who === 'w' ? 0 : 1], 'Is still waiting for you to open the app so they can roll.');
    t.send(who, before.phase === 'dice' ? { type: 'link' } : turn(before));
    const after = t.state();
    // Their own number was the last one and gave them dice to play: still the same turn. Everything else is news to somebody.
    const theirs = before.phase === 'dice' && after.phase === 'move' && after.turn === who;
    assert.equal(sameWait(before, after), theirs);
    seen[theirs ? 'same' : 'other']++;
    before = after;
  }
  assert.ok(seen.same > 0 && seen.other > 0, JSON.stringify(seen));
});

test('text that does not fit into bytes is refused, and in a record it is a false one', () => {
  assert.throws(() => sha256Hex('\u0161'), /Only bytes/); // would otherwise have the hash of 'a' with a spilled bit
  const t = table({ length: 3, clock: null, fair: true });
  t.settle();
  const events = t.claim.events.map((e, i) => (i ? e : { ...e, note: '\u0161' }));
  assert.throws(() => verify(t.pins.w, { ...t.claim, events }, 'w'), Tampered);
});

test('times that run backwards are made up; two servers may differ a little', () => {
  const t = table({ length: 3, clock: null, fair: true });
  t.settle();
  const last = t.claim.events.length - 1;
  const shift = (by: number) => ({ ...t.claim, events: t.claim.events.map((e, i) => ({ ...e, at: e.at + 1_000_000 - (i === last ? by : 0) })) });
  assert.throws(() => verify({ ...firstPin(shift(0)), sent: t.pins.w.sent }, shift(60_000), 'w'), Tampered);
  assert.doesNotThrow(() => verify({ ...firstPin(shift(0)), sent: t.pins.w.sent }, shift(5000), 'w'));
});

test('an older draw offer cannot be taken up once this phone has shown its next number', () => {
  const t = table({ length: 3, clock: null, fair: true });
  let m = t.settle();
  t.send(actor(m)!, turn(m));
  m = t.settle();
  const me = actor(m)!;
  const them: Color = me === 'w' ? 'b' : 'w';
  assert.equal(m.phase, 'roll');
  t.send(me, { type: 'offerDraw' });
  t.send(me, { type: 'roll' });
  // The server keeps the roll back and lets them accept.
  const claim = { ...t.claim, events: [...t.claim.events.slice(0, -1), { by: them, action: { type: 'acceptDraw' as const }, at: 99 }] };
  assert.throws(() => verify(t.pins[me], claim, me), Tampered);
  // Even if it then refuses the roll, which takes it off this phone's list.
  assert.ok(!agreed({ ...t.pins[me], sent: t.pins[me].sent.slice(0, -1) }, claim, me, null));
  assert.ok(agreed({ ...t.pins[me], shown: null, sent: t.pins[me].sent.slice(0, -1) }, claim, me, null));
});

test('an action whose answer got lost counts only where it was sent, not when it suits the server', () => {
  const t = table({ length: 3, clock: null, fair: true });
  let m = t.settle();
  t.send(actor(m)!, turn(m));
  m = t.settle();
  const me = actor(m)!;
  const them: Color = me === 'w' ? 'b' : 'w';
  assert.equal(m.phase, 'roll');
  const sentAt = t.claim.events.length;
  const lost: Action = { type: 'resign', scope: 'match' };
  t.pins[me] = noteSent(verify(t.pins[me], t.claim, me).pin, lost, sentAt);
  const withLost = (events: MatchEvent[]) => ({ ...t.claim, events: [...events, { by: me, action: lost, at: 99 }] });
  assert.doesNotThrow(() => verify(t.pins[me], withLost(t.claim.events), me), 'it did arrive after all');
  const off: MatchEvent = { by: them, action: { type: 'takeOff', on: false }, at: 98 };
  assert.doesNotThrow(() => verify(t.pins[me], withLost([...t.claim.events, off]), me), 'only a switch came between');
  const kept = t.pins[me];
  t.send(me, { type: 'roll' });
  t.settle();
  t.send(me, turn(t.state()));
  const late = withLost(t.claim.events);
  assert.throws(() => verify(t.pins[me], late, me), Tampered);
  assert.ok(!agreed(t.pins[me], late, me, them), 'nor does it explain an end that does not check out');
  assert.ok(agreed(kept, late, me, them));
  // What an older version noted has no place, and is no alarm.
  assert.doesNotThrow(() => verify({ ...t.pins[me], places: undefined }, late, me));
  // The same one sent again later counts there, and only once.
  const again = noteSent(verify(t.pins[me], t.claim, me).pin, lost, t.claim.events.length);
  assert.doesNotThrow(() => verify(again, late, me));
  assert.throws(() => verify(noteRefused(again, lost), late, me), Tampered);
});

test('a switch of "taking off" that plays a turn makes an action sent before it too late', () => {
  const before = { game: 1, phase: 'move', log: [] } as unknown as Match;
  assert.ok(leavesTurn({ type: 'takeOff' }, before, { ...before }));
  assert.ok(!leavesTurn({ type: 'takeOff' }, before, { ...before, phase: 'roll', log: [{} as never] }));
  assert.ok(!leavesTurn({ type: 'takeOff', link: 'x' }, before, before));
  assert.ok(leavesTurn({ type: 'offerDraw' }, before, { ...before, draw: { w: 'offered' } }));
  assert.ok(!leavesTurn({ type: 'link' }, before, before));
});
