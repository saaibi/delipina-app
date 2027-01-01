CREATE TABLE announcements (
 id uuid PRIMARY KEY,
 created_by uuid REFERENCES users(id) ON DELETE SET NULL,
 request_key uuid NOT NULL,
 title text NOT NULL,
 message text NOT NULL DEFAULT '',
 image bytea NOT NULL,
 image_mime text NOT NULL,
 audience text NOT NULL CHECK (audience IN ('all','clients','staff','selected')),
 selected_ids jsonb NOT NULL DEFAULT '[]',
 source_id uuid REFERENCES announcements(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '24 hours'),
 UNIQUE(created_by, request_key)
);
CREATE TABLE announcement_recipients (
 announcement_id uuid NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 closed_at timestamptz,
 PRIMARY KEY(announcement_id,user_id)
);
CREATE INDEX announcement_pending ON announcement_recipients(user_id,announcement_id) WHERE closed_at IS NULL;
CREATE INDEX announcement_history ON announcements(created_at DESC,id DESC);
ALTER TABLE notifications ADD COLUMN expires_at timestamptz;
