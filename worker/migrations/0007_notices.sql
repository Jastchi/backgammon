-- When somebody last caused a notification of a kind that can be asked for again and again (worker/notify.ts).
CREATE TABLE notices (
  sender   TEXT NOT NULL REFERENCES users (id),
  receiver TEXT NOT NULL REFERENCES users (id),
  kind     TEXT NOT NULL,
  at       INTEGER NOT NULL,
  PRIMARY KEY (sender, receiver, kind)
) WITHOUT ROWID;
CREATE INDEX notices_receiver ON notices (receiver);
