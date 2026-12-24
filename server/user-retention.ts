import { tx } from "./db.js";
import { randomUUID } from "node:crypto";
let pending: Promise<number> | null = null,
  last = 0;
/** Remove credentials after 20 days; retain an anonymous FK anchor only if history needs it. */
export async function purgeExpiredUsers(force = false): Promise<number> {
  if (
    !force &&
    (process.env.DISABLE_AUTOMATIC_JOBS === "true" || Date.now() - last < 60000)
  )
    return 0;
  if (pending) return pending;
  pending = tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext('delipina:users'))");
    const rows = (
      await c.query(
        "SELECT id FROM users WHERE deleted_at<=now()-interval '20 days' AND purged_at IS NULL AND NOT active ORDER BY deleted_at FOR UPDATE LIMIT 100",
      )
    ).rows;
    for (const u of rows) {
      await c.query("DELETE FROM sessions WHERE user_id=$1", [u.id]);
      await c.query("DELETE FROM subscriptions WHERE user_id=$1", [u.id]);
      await c.query("DELETE FROM native_push_devices WHERE user_id=$1", [u.id]);
      await c.query(
        "DELETE FROM push_deliveries WHERE notification_id IN (SELECT id FROM notifications WHERE user_id=$1)",
        [u.id],
      );
      await c.query("DELETE FROM notifications WHERE user_id=$1", [u.id]);
      await c.query("DELETE FROM idempotency WHERE user_id=$1", [u.id]);
      await c.query("DELETE FROM locations WHERE courier_id=$1", [u.id]);
      await c.query("DELETE FROM prices WHERE client_id=$1", [u.id]);
      await c.query(
        "UPDATE order_schedules SET active=false,last_error='Usuario eliminado definitivamente' WHERE client_id=$1 OR created_by=$1",
        [u.id],
      );
      await c.query("SAVEPOINT delete_user");
      try {
        await c.query("DELETE FROM users WHERE id=$1", [u.id]);
        await c.query("RELEASE SAVEPOINT delete_user");
      } catch (e) {
        await c.query("ROLLBACK TO SAVEPOINT delete_user");
        await c.query("RELEASE SAVEPOINT delete_user");
        if (e.code !== "23503") throw e;
        await c.query(
          "UPDATE users SET email=$2,name='Usuario eliminado',google_sub=NULL,apple_sub=NULL,avatar_url=NULL,permissions='[]',active=false,purged_at=now(),credit_limit=credit_used WHERE id=$1",
          [u.id, "eliminado-" + randomUUID() + "@deleted.invalid"],
        );
      }
      await c.query(
        "INSERT INTO audit(action,entity_type,entity_id,details) VALUES('user-permanently-deleted','user',$1,'{\"retentionDays\":20}')",
        [u.id],
      );
    }
    return rows.length;
  })
    .then((n) => {
      last = Date.now();
      return n;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}
