// The wire contract between the app and the Worker. Types only.
import type { MatchEvent } from './fair';
import type { LogEntry, Match } from './match';
import type { Color, Position } from './rules';

export interface ClockSetting {
  /** Free seconds at the start of every decision, before the bank is touched. 0 = none. */
  perMove: number;
  /** Seconds each player has for a whole game once `perMove` is used up. 0 = none. */
  bank: number;
}
export interface MatchSettings {
  /** Points needed to win. */
  length: 1 | 3 | 5 | 7 | 9 | 11;
  /** null = no time limit. At least one of perMove/bank is > 0 otherwise. */
  clock: ClockSetting | null;
  /** Provably fair dice (fair.ts): every roll needs a number from both phones. Either player can ask; absent = off. */
  fair?: boolean;
}

/** What is public of a match's fair dice. The seals are also there when they are off, so that whoever joins can turn them on. */
export interface FairDice {
  /** The seal of each player's secret list (fair.ts); the one who joins has none until they do. */
  creator: string;
  joiner: string | null;
  /** Everything that happened, for the phones to check. Empty if the dice are not fair. */
  events: MatchEvent[];
}

export interface Person { id: string; name: string }
/** `online`: has the app open in front of them. `lastSeen`: when that ended; null = never. */
export interface Presence { online: boolean; lastSeen: number | null }
export interface Friend extends Person, Presence {
  /** Finished matches between the two of you, from your side. */
  record: { won: number; lost: number };
}
export interface Me extends Person {
  /** Goes in the personal add-me link: /add/<friendCode> */
  friendCode: string;
  /** Whether a sign-in code exists, i.e. the account survives losing this device. */
  hasSignInCode: boolean;
  hasPasskey: boolean;
  /** This session has to show a passkey or the sign-in code before it changes either, or deletes the account. */
  needsProof: boolean;
  createdAt: number;
  stats: { played: number; won: number; gammons: number };
}

/** open: waiting for someone to join. active: being played. finished: has a winner, or ended as a draw. closed: cancelled or declined. */
export type MatchStatus = 'open' | 'active' | 'finished' | 'closed';
export interface MatchSummary {
  code: string;
  status: MatchStatus;
  settings: MatchSettings;
  /** The other player, or the friend who was challenged while still open; null for an open link invite. */
  opponent: (Person & Partial<Presence>) | null;
  /** Open challenge addressed to you: accept or decline. */
  incoming: boolean;
  yourMove: boolean;
  score: { you: number; them: number };
  /** Your colour; null while open (colours are drawn when someone joins). */
  you: Color | null;
  /** The current board, for thumbnails; null while open. */
  position: Position | null;
  won: boolean | null;
  /** Of an active match: since when it has waited for whoever has to act. Rolling the dice does not restart it. */
  updatedAt: number;
}
export interface MatchView {
  code: string;
  status: MatchStatus;
  settings: MatchSettings;
  white: Person;
  black: Person | null;
  /** The friend this open match is addressed to, if any. */
  invited: Person | null;
  winner: 'w' | 'b' | null;
  /** Rises by one on every change; send it back with an action. */
  version: number;
  match: Match | null;
  fair: FairDice | null;
  /** Code of the rematch once either player asked for one. */
  rematch: string | null;
  /** One of the players has deleted their account since. */
  gone: boolean;
  /** Server time when this was produced, so clients can correct their clock. */
  now: number;
  /** As in MatchSummary. */
  updatedAt: number;
}
/** The record of an earlier game of a match. */
export interface PlayedGame { game: number; log: LogEntry[] }
/** You and one other player. */
export interface History {
  person: Person;
  /** They have deleted their account since. */
  gone: boolean;
  /** Every finished match between you, latest first. */
  matches: MatchSummary[];
}
/** Everything the three tabs need, in one request. */
export interface Home {
  me: Me;
  /** Open and active matches, plus the 20 latest finished ones. */
  matches: MatchSummary[];
  friends: Friend[];
  /** People who asked to be your friend. */
  requests: Person[];
  /** People you asked. */
  requested: Person[];
  /** What a device needs to subscribe to notifications; null = this server sends none. */
  pushKey: string | null;
}
/** Public: shown on an invite link before the visitor has an account. */
/** `addressed`: only one particular friend may join. */
export interface InvitePreview {
  from: Person; settings: MatchSettings; status: MatchStatus; addressed: boolean;
  /** FairDice.creator; fair dice can be asked for when it is there. */
  seal: string | null;
}

/** One way back into the account. `id` is what the device calls it. */
export interface PasskeyInfo { id: string; createdAt: number }

/** Shows that it is the owner who asks: a passkey's answer, or the current sign-in code. */
export type Proof = { passkey: object } | { code: string };
export interface Session { token: string; me: Me }
/** Server → client over the socket. `home` means "refetch /api/home". */
export type Push = { type: 'match'; match: MatchView } | { type: 'home' } | ({ type: 'presence'; id: string } & Presence);
/** Sent when joining, and for a rematch. `seal` is used only if the dice are fair, which `fair` asks for. */
export interface JoinBody { seal: string; fair?: boolean }
