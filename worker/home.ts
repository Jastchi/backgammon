// Everything the three tabs need, in one answer.
import type { Home } from '../app/src/contract';
import { relations, type RelationRow } from './friends';
import type { Signed } from './http';
import { currentMatches, finishedMatches, isOverdue, summary, type MatchRow } from './match-rows';
import { loadCurrent } from './match-writes';
import { me, records, type RecordRow } from './me';
import { pushKey } from './notify';

export async function home(c: Signed): Promise<Home> {
  const { db, user } = c;
  const read = () => db.batch([currentMatches(db, user.id), finishedMatches(db, user.id), records(db, user.id), relations(db, user.id)]);
  let results = await read();
  // Matches whose clock ran out while nobody looked. Rare, and capped because D1 allows 50 queries per request.
  const overdue = (results[0].results as unknown as MatchRow[]).filter(isOverdue).slice(0, 10);
  if (overdue.length > 0) {
    await Promise.all(overdue.map((row) => loadCurrent(c, row.code)));
    results = await read();
  }
  const [current, finished, recordRows, people] = results.map((r) => r.results) as unknown as [MatchRow[], MatchRow[], RecordRow[], RelationRow[]];
  const record = new Map(recordRows.map((r) => [r.opponent, r]));
  const requests = people.filter((p) => p.status === 'requested');
  const plain = ({ id, name }: RelationRow) => ({ id, name });
  return {
    me: me(user, recordRows),
    matches: [...current, ...finished].map((row) => summary(row, user.id)),
    friends: people.filter((p) => p.status === 'friends').map((p) => {
      const r = record.get(p.id);
      return { ...plain(p), online: p.online === 1, lastSeen: p.last_seen, record: { won: r?.won ?? 0, lost: (r?.played ?? 0) - (r?.won ?? 0) } };
    }),
    requests: requests.filter((p) => p.requested_by !== user.id).map(plain),
    requested: requests.filter((p) => p.requested_by === user.id).map(plain),
    pushKey: pushKey(c.env),
  };
}
