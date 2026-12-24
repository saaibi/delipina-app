ALTER TABLE users ADD COLUMN apple_sub text UNIQUE;
CREATE TABLE apple_login_challenges (
  nonce text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX apple_login_challenges_expiry_idx ON apple_login_challenges(expires_at);
