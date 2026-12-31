-- Passkeys bring an account back on any device its owner is signed in to with Apple, Google or a password manager.
CREATE TABLE passkeys (
  id         TEXT PRIMARY KEY,        -- credential id, base64url
  user_id    TEXT NOT NULL REFERENCES users (id),
  public_key TEXT NOT NULL,           -- base64url
  counter    INTEGER NOT NULL,        -- stays 0 for passkeys that are synced between devices
  transports TEXT NOT NULL,           -- JSON array
  created_at INTEGER NOT NULL
);
CREATE INDEX passkeys_user ON passkeys (user_id);

-- What a passkey has to sign. Each works once: using it deletes it.
CREATE TABLE challenges (
  challenge  TEXT PRIMARY KEY,
  user_id    TEXT,                    -- who is adding a passkey; null = someone signing in
  expires_at INTEGER NOT NULL
);
