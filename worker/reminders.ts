// Reminders about matches that wait for somebody, sent by the hourly run.
import type { Match } from '../app/src/match';
import { reminder, type News } from '../app/src/news';
import type { Context } from './http';
import { SHORT_STATE } from './match-rows';
import { notifyAll } from './notify';

const HOUR = 3_600_000;
/** Then never again, until the match waits for somebody anew. */
const REMIND_AFTER_DAYS = [1, 3, 7];
/** Per player and run: all reminders of an hour share the 50 messages of a run. The app lists every match. */
const MAX_REMINDERS = 3;

/**
 * Reminds whoever an untimed match has been waiting for. Runs every hour and takes the waits that reached one of the
 * ages in the hour before `at`, so each is found once per age without a note in the database; a run that fails is not repeated.
 * Starting from the users lets the index on `white` find the matches; the other way round reads all matches ever played.
 * ponytail: all in one run, where the free plan allows 50 messages to devices and 10 ms of CPU time
 * (encrypting and signing them counts); use a queue if an hour ever has more.
 */
export async function remind(c: Context, at: number): Promise<void> {
  const until = Math.round(at / HOUR) * HOUR; // whole hours, so that neighbouring runs meet exactly
  const hours = REMIND_AFTER_DAYS.map((days) => until - (days * 24 + 1) * HOUR);
  const { results } = await c.db.prepare(
    `SELECT m.code, m.white, m.black, w.name AS white_name, b.name AS black_name, ${SHORT_STATE}, m.updated_at
     FROM users w CROSS JOIN json_each(?1) began CROSS JOIN matches m ON m.white = w.id JOIN users b ON b.id = m.black
     WHERE m.status = 'active' AND m.updated_at >= began.value AND m.updated_at < began.value + ${HOUR} AND m.settings ->> '$.clock' IS NULL
       AND w.deleted_at IS NULL AND b.deleted_at IS NULL`,
  ).bind(JSON.stringify(hours)).all<{ code: string; white: string; black: string; white_name: string; black_name: string; state: string; updated_at: number }>();
  const all = new Map<string, News[]>();
  const tell = (id: string, news: News | null) => {
    const before = all.get(id) ?? [];
    if (news && before.length < MAX_REMINDERS) all.set(id, [...before, news]);
  };
  for (const row of results) {
    const match = JSON.parse(row.state) as Match;
    const days = Math.floor((until - row.updated_at) / (24 * HOUR));
    tell(row.white, reminder(match, 'w', row.black_name, row.code, days));
    tell(row.black, reminder(match, 'b', row.white_name, row.code, days));
  }
  await notifyAll(c, all);
}
