CREATE INDEX notifications_visible_page
  ON notifications(user_id, updated_at DESC, id DESC)
  WHERE NOT dismissed;
