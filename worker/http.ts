// What every handler needs: the environment, who is asking, errors meant for people, and random codes.
import type { Hub } from './hub';

export interface Env {
  DB: D1Database;
  /** The web build. Any path that is not a file gives index.html. */
  ASSETS: Fetcher;
  HUB: DurableObjectNamespace<Hub>;
  /** 20 a minute per key: see `limit`. */
  VISITORS: RateLimit;
  /** Secret: signs notifications. See webpush.ts. */
  VAPID_KEY?: string;
  /** The address of the site, for work that no request started. */
  ORIGIN: string;
}
export interface User {
  id: string;
  name: string;
  friend_code: string;
  signin_hash: string | null;
  has_passkey: number;
  /** Whether this session has to show a passkey or the sign-in code before it changes them: see proof.ts. */
  needs_proof: number;
  created_at: number;
}
/** The columns of a `User`, from `users u`. */
export const USER = `u.id, u.name, u.friend_code, u.signin_hash, u.created_at, EXISTS (SELECT 1 FROM passkeys k WHERE k.user_id = u.id) AS has_passkey`;
/** One request, or one scheduled run. `later` is for work that must not delay or fail the response. */
export interface Context {
  env: Env;
  db: D1Database;
  origin: string;
  user?: User;
  later: (work: Promise<unknown>) => void;
}
export interface Signed extends Context {
  user: User;
  tokenHash: string;
}

/** `message` is shown to the person as it is. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}


export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

const MAX_BODY = 10_000;
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = Number(req.headers.get('content-length')) > MAX_BODY ? Infinity : 0; // refused without reading it
  // The length may be left out, so stop as soon as it is too much instead of holding all of it in memory first.
  if (size === 0 && req.body) for await (const part of req.body as ReadableStream<Uint8Array<ArrayBuffer>>) { parts.push(part); size += part.length; if (size > MAX_BODY) break; }
  if (size > MAX_BODY) throw new HttpError(413, 'That is too much data.');
  const text = await new Blob(parts).text();
  if (!text) return {};
  try {
    const body: unknown = JSON.parse(text);
    if (body && typeof body === 'object') return body as Record<string, unknown>;
  } catch { /* falls through to the error below */ }
  throw new HttpError(400, 'The request could not be read.');
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 characters, 5 bits each; no 0/O or 1/I
export const randomCode = (length: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => ALPHABET[byte & 31]).join('');
/** Codes as people type them: any case, with or without dashes and spaces. */
export const normaliseCode = (code: unknown) => (typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '');

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (text: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** Who gets 401 is signed out by the app. */
export const signedOut = () => new HttpError(401, 'Please sign in again.');
/** SQL: whether none of these people, given as parameters like "?1, ?2", has deleted their account. */
export const noneGone = (ids: string) => `NOT EXISTS (SELECT 1 FROM users WHERE id IN (${ids}) AND deleted_at IS NOT NULL)`;
