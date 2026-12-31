-- Pairs who were friends until one of them ended it: neither may challenge the other directly, also not by a rematch,
-- until they are friends again. The row stays when they are; what counts then is the friendship.
CREATE TABLE removed_friends (
  user_a TEXT NOT NULL REFERENCES users (id),
  user_b TEXT NOT NULL REFERENCES users (id),
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
) WITHOUT ROWID;
CREATE INDEX removed_friends_b ON removed_friends (user_b);

-- The oldest version an action may still name, when all that has happened since is somebody switching "taking off" with
-- nothing played (save in worker/matches.ts); null = only the present version.
ALTER TABLE matches ADD COLUMN good_since INTEGER;
