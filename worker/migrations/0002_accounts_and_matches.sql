-- Accounts, friends and matches. The old `games` table stays as it is; nothing reads it any more.

-- Deleting an account blanks it (name, codes) but keeps the row, because the opponents keep their match history.
CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  name_key    TEXT UNIQUE,            -- lower-cased name; null once deleted, so the name is free again
  friend_code TEXT UNIQUE,            -- null once deleted
  signin_hash TEXT UNIQUE,            -- SHA-256 of the sign-in code; null = none made
  online      INTEGER NOT NULL DEFAULT 0,
  last_seen   INTEGER,                -- when the last connection closed; null = never connected
  created_at  INTEGER NOT NULL,
  deleted_at  INTEGER
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,        -- SHA-256; the token itself is only on the device
  user_id    TEXT NOT NULL REFERENCES users (id),
  created_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- One row per pair, smaller id first, so two people can never have two relations.
CREATE TABLE friendships (
  user_a       TEXT NOT NULL REFERENCES users (id),
  user_b       TEXT NOT NULL REFERENCES users (id),
  status       TEXT NOT NULL CHECK (status IN ('requested', 'friends')),
  requested_by TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX friendships_b ON friendships (user_b);

CREATE TABLE matches (
  code       TEXT PRIMARY KEY,
  status     TEXT NOT NULL CHECK (status IN ('open', 'active', 'finished', 'closed')),
  settings   TEXT NOT NULL,           -- JSON MatchSettings
  white      TEXT NOT NULL REFERENCES users (id), -- the creator while open; colours are drawn on joining
  black      TEXT REFERENCES users (id),
  created_by TEXT NOT NULL REFERENCES users (id),
  invited    TEXT REFERENCES users (id), -- only this person may join; null = anyone with the link
  state      TEXT,                    -- JSON Match; null until joined
  winner     TEXT CHECK (winner IN ('w', 'b')),
  gammons_w  INTEGER NOT NULL DEFAULT 0, -- games won double or triple, kept here so statistics need no JSON
  gammons_b  INTEGER NOT NULL DEFAULT 0,
  rematch_of TEXT REFERENCES matches (code),
  version    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX matches_white ON matches (white, status, updated_at);
CREATE INDEX matches_black ON matches (black, status, updated_at);
CREATE INDEX matches_invited ON matches (invited, status);
-- One live rematch per match, however many people ask at once. A cancelled or declined one may be asked for again.
CREATE UNIQUE INDEX matches_rematch ON matches (rematch_of) WHERE status <> 'closed';
