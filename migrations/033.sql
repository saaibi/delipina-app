ALTER TABLE users ADD COLUMN purged_at timestamptz;
CREATE INDEX users_retention_due_idx ON users(deleted_at) WHERE deleted_at IS NOT NULL AND purged_at IS NULL;
ALTER TABLE business_days ADD COLUMN deleted_at timestamptz;
ALTER TABLE business_days ADD COLUMN deleted_by uuid REFERENCES users(id);
