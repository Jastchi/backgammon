-- When the present sign-in code was made; null = none, or made before this was noted. See proof.ts.
ALTER TABLE users ADD COLUMN signin_at INTEGER;
