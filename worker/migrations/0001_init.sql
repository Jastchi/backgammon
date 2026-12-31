CREATE TABLE games (
  code       TEXT PRIMARY KEY,
  white      TEXT NOT NULL,
  black      TEXT,
  status     TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','active','finished')),
  winner     TEXT,
  state      TEXT,
  version    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX games_white ON games (white);
CREATE INDEX games_black ON games (black);
