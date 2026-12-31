// A real `wrangler dev` with an empty database of its own, plus a small client. Used by the API test.
import { execFile, spawn } from 'node:child_process';
import { copyFile, glob, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { createServer as createSite } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const WORKER = join(import.meta.dirname, '..');
const WRANGLER = join(WORKER, 'node_modules/.bin/wrangler');

/** How long a write waits that asked for it (slow-writes.ts). The machines of GitHub are slow and shared, so they get more. */
const HOLD_MS = process.env.CI ? 600 : 60;
/** Until requests with slow writes have read everything, and none has written. */
export const allHaveRead = () => new Promise((r) => { setTimeout(r, HOLD_MS * 0.4); });

const isFree = (port: number) => new Promise<boolean>((done) => {
  const probe = createServer().once('error', () => done(false)).once('listening', () => probe.close(() => done(true)));
  probe.listen(port, '127.0.0.1');
});
async function freePort(): Promise<number> {
  for (let port = 8800; port <= 8809; port++) if (await isFree(port)) return port;
  throw new Error('no free port in 8800-8809');
}

export async function startServer() {
  const dir = await mkdtemp(join(tmpdir(), 'backgammon-api-'));
  const site = join(dir, 'site');
  await mkdir(site);
  await copyFile(join(WORKER, '../app/public/index.html'), join(site, 'index.html'));
  await copyFile(join(WORKER, '../app/public/_headers'), join(site, '_headers'));
  const local = ['-c', 'wrangler.local.json', '--persist-to', join(dir, 'state')];
  const run = promisify(execFile);
  await run(WRANGLER, ['d1', 'migrations', 'apply', 'DB', '--local', ...local], { cwd: WORKER, env: { ...process.env, CI: '1' } });

  // Stands in for Google's push service: keeps what arrives, and answers with `status`.
  const pushes: { path: string; headers: Record<string, unknown>; body: Buffer }[] = [];
  const sink = { status: 201 };
  const service = createSite(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    pushes.push({ path: req.url!, headers: req.headers, body: Buffer.concat(parts) });
    res.writeHead(sink.status).end();
  });
  await new Promise<void>((done) => { service.listen(0, '127.0.0.1', done); });
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const vapid = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));

  const port = await freePort();
  const output: string[] = [];
  // Its own process group, so that stopping it also stops the runtime it starts, and nothing else.
  const child = spawn(WRANGLER, ['dev', 'test/slow-writes.ts', ...local, '--assets', site, '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0',
    '--var', `VAPID_KEY:${vapid}`, '--var', `PUSH_SINK:http://127.0.0.1:${(service.address() as { port: number }).port}`, '--var', `HOLD_MS:${HOLD_MS}`],
    { cwd: WORKER, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } });
  child.stdout.on('data', (d) => output.push(String(d)));
  child.stderr.on('data', (d) => output.push(String(d)));
  const stop = async () => {
    const gone = new Promise((done) => child.once('exit', done));
    if (child.exitCode === null) { process.kill(-child.pid!, 'SIGTERM'); await gone; }
    service.close();
    await rm(dir, { recursive: true, force: true });
  };
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/api/home`).then((r) => r.status === 401, () => false)) break;
    if (i > 150 || child.exitCode !== null) { await stop(); throw new Error(`wrangler dev did not start:\n${output.join('')}`); }
    await new Promise((r) => setTimeout(r, 200));
  }
  /** Looks into the database itself, for what the API does not show. */
  const query = async (sql: string, ...values: (string | number)[]) => {
    for await (const file of glob(join(dir, 'state/v3/d1/**/*.sqlite'))) {
      // Writable for the few things a test cannot wait for, such as a week going by.
      const db = new DatabaseSync(file, { readOnly: /^SELECT/i.test(sql) });
      try {
        if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'matches'").get()) return db.prepare(sql).all(...values).map((row) => ({ ...row }));
      } finally { db.close(); }
    }
    throw new Error('no database found');
  };
  return { base, stop, output, query, pushes, sink, vapid: pair.publicKey };
}

export interface Reply<T> { status: number; data: T & { error?: string } }
export async function request<T = any>(base: string, path: string, token?: string, body?: unknown, slowWrites = false): Promise<Reply<T>> {
  const res = await fetch(`${base}/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(slowWrites && { 'x-slow-writes': '1' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() as T & { error?: string } };
}
