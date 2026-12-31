-- The record of every earlier game of a match, for watching it again. `matches.state` only holds the latest one:
-- it is written and sent with every move, so it has to stay small.
CREATE TABLE played_games (
  match_code TEXT NOT NULL REFERENCES matches (code),
  game       INTEGER NOT NULL,        -- 1-based, as in Match.game
  log        TEXT NOT NULL,           -- JSON LogEntry[]
  PRIMARY KEY (match_code, game)
) WITHOUT ROWID;
