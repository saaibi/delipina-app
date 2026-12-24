ALTER TABLE apple_login_challenges
  ADD COLUMN audience text NOT NULL DEFAULT 'com.delipina.app',
  ADD COLUMN state text,
  ADD COLUMN binding_hash text,
  ADD COLUMN link_user_id uuid;
