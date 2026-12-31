-- Where to send notifications: at most one address per session, so signing out on a device also silences it.
CREATE TABLE push_subscriptions (
  token_hash TEXT PRIMARY KEY,        -- the session
  user_id    TEXT NOT NULL REFERENCES users (id),
  endpoint   TEXT NOT NULL UNIQUE,    -- the device's address at its push service
  p256dh     TEXT NOT NULL,           -- the device's public key, base64url
  auth       TEXT NOT NULL,           -- shared secret with the device, base64url
  created_at INTEGER NOT NULL
);
CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);
