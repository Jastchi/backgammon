import { Platform } from 'react-native';
import type { History, Home, InvitePreview, JoinBody, MatchSettings, MatchView, PasskeyInfo, Person, PlayedGame, Proof, Session } from './contract';
import type { Action } from './match';
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';

/** Empty on the web (same origin as the Worker); native builds set EXPO_PUBLIC_API_URL. */
export const ORIGIN = process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin : 'http://localhost:8799');

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

let token: string | null = null;
export const setToken = (t: string | null) => { token = t; };

// A request that never answers counts as no connection: the dice lock can be held while one runs.
const TIMEOUT_MS = 20_000;

async function call<T>(path: string, body?: object): Promise<T> {
  let res: Response;
  const asker = token;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    res = await fetch(`${ORIGIN}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: abort.signal,
    });
  } catch {
    throw new ApiError(0, 'No connection. Check your internet and try again.');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  // What was asked for one account must never reach the next one on this device.
  if (token !== asker) throw new ApiError(0, 'You have signed out since.');
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'That didn’t work. Try again.');
  return data as T;
}

const id = encodeURIComponent;
export const api = {
  signUp: (name: string) => call<Session>('signup', { name }),
  signIn: (code: string) => call<Session>('signin', { code }),
  signInOptions: () => call<PublicKeyCredentialRequestOptionsJSON>('signin/options', {}),
  signInWithPasskey: (answer: AuthenticationResponseJSON) => call<Session>('signin/passkey', answer),
  passkeyOptions: () => call<PublicKeyCredentialCreationOptionsJSON>('passkeys/options', {}),
  /** For any request that takes a proof. */
  proofOptions: () => call<PublicKeyCredentialRequestOptionsJSON>('proof', {}),
  addPasskey: (answer: RegistrationResponseJSON, proof?: Proof) => call<object>('passkeys', { ...answer, proof }),
  passkeys: () => call<PasskeyInfo[]>('passkeys'),
  passkeyRemoval: (passkeyId: string) => call<PublicKeyCredentialRequestOptionsJSON>(`passkeys/${id(passkeyId)}/removal`, {}),
  removePasskey: (passkeyId: string, proof?: Proof) => call<object>(`passkeys/${id(passkeyId)}/remove`, { proof }),
  subscribe: (device: { endpoint: string; p256dh: string; auth: string }) => call<object>('push', device),
  unsubscribe: () => call<object>('push/off', {}),
  signOut: () => call<object>('signout', {}),
  signOutLate: (session: string) => call<object>('signout/late', { session }),
  signOutOthers: () => call<object>('signout/others', {}),
  createSignInCode: (proof?: Proof) => call<{ code: string }>('signin-code', { proof }),
  deleteAccount: (proof?: Proof) => call<object>('me/delete', { proof }),
  home: () => call<Home>('home'),

  invite: (code: string) => call<InvitePreview>(`invites/${id(code)}`),
  createMatch: (settings: MatchSettings, friendId: string | undefined, seal: string) => call<MatchView>('matches', { settings, friendId, seal }),
  match: (code: string) => call<MatchView>(`matches/${id(code)}`),
  playedGames: (code: string) => call<PlayedGame[]>(`matches/${id(code)}/games`),
  join: (code: string, body: JoinBody) => call<MatchView>(`matches/${id(code)}/join`, body),
  decline: (code: string) => call<MatchView>(`matches/${id(code)}/decline`, {}),
  cancel: (code: string) => call<MatchView>(`matches/${id(code)}/cancel`, {}),
  rematch: (code: string, body: JoinBody) => call<MatchView>(`matches/${id(code)}/rematch`, body),
  act: (code: string, version: number, action: Action) => call<MatchView>(`matches/${id(code)}/act`, { version, action }),

  person: (friendCode: string) => call<Person>(`people/${id(friendCode)}`),
  history: (personId: string) => call<History>(`people/${id(personId)}/matches`),
  newFriendCode: () => call<{ friendCode: string }>('friend-code', {}),
  /** `personId`: only if the name is still theirs. */
  addFriend: (name: string, personId?: string) => call<{ status: 'requested' | 'friends' }>('friends', { name, id: personId }),
  addFriendByLink: (code: string) => call<Person>('friends/link', { code }),
  acceptFriend: (personId: string) => call<object>(`friends/${id(personId)}/accept`, {}),
  removeFriend: (personId: string) => call<object>(`friends/${id(personId)}/remove`, {}),
};
