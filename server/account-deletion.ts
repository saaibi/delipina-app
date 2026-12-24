import { createHash } from "node:crypto";
import { pool, tx, fail } from "./db.js";
import { auth } from "./domain.js";
import {
  appleAudience,
  appleWebConfig,
  exchangeAppleCode,
  verifyAppleIdentity,
  revokeAppleToken,
} from "./apple-auth.js";

export async function requestAccountDeletion(req: any, apple = false) {
  const actor = auth(req);
  if (req.body?.confirmation !== "ELIMINAR")
    fail(400, "Escribe ELIMINAR para confirmar");
  // Keep a viable business administrator; this check occurs before revocation.
  if (
    actor.role === "admin" &&
    Number(
      (
        await pool.query(
          "SELECT count(*) n FROM users WHERE role='admin' AND active",
        )
      ).rows[0].n,
    ) <= 1
  )
    fail(
      409,
      "Asigna otro administrador antes de eliminar tu cuenta administrativa",
    );
  if (actor.apple_sub) {
    if (!apple)
      fail(409, "Confirma tu identidad con Apple para eliminar esta cuenta");
    const nonce = req.body.nonce;
    if (typeof nonce !== "string" || !/^[a-f0-9]{64}$/.test(nonce))
      fail(401, "Reinicia la confirmación con Apple");
    const challenge = (
      await pool.query(
        "SELECT * FROM apple_login_challenges WHERE nonce=$1 AND expires_at>now()",
        [nonce],
      )
    ).rows[0];
    if (!challenge) fail(401, "La confirmación con Apple expiró");
    const web = !!challenge.binding_hash;
    if (
      web &&
      (req.body.state !== challenge.state ||
        challenge.link_user_id !== actor.id ||
        typeof req.cookies.apple_web !== "string" ||
        createHash("sha256").update(req.cookies.apple_web).digest("hex") !==
          challenge.binding_hash ||
        challenge.audience !== appleWebConfig()?.clientId)
    )
      fail(401, "Confirma desde el navegador que inició la solicitud");
    if (!web && challenge.audience !== appleAudience)
      fail(401, "Acceso Apple no válido");
    // First verify the returned identity before exchanging or revoking any authorization.
    if (!web) {
      let identity;
      try {
        identity = await verifyAppleIdentity(req.body.credential, nonce);
      } catch {
        fail(401, "Identidad Apple no válida");
      }
      if (identity.sub !== actor.apple_sub)
        fail(403, "Confirma con la cuenta Apple vinculada a tu usuario");
    }
    if (
      !(
        await pool.query(
          "DELETE FROM apple_login_challenges WHERE nonce=$1 AND expires_at>now() RETURNING nonce",
          [nonce],
        )
      ).rowCount
    )
      fail(401, "Confirmación Apple ya utilizada");
    try {
      const tokens = await exchangeAppleCode(req.body.code, challenge.audience);
      const identity = await verifyAppleIdentity(
        tokens.id_token,
        nonce,
        undefined,
        challenge.audience,
      );
      if (identity.sub !== actor.apple_sub)
        fail(403, "La cuenta Apple no corresponde a este usuario");
      await revokeAppleToken(tokens.access_token, challenge.audience);
    } catch {
      fail(
        401,
        "No se pudo revocar el acceso Apple. La cuenta permanece activa; intenta nuevamente.",
      );
    }
  } else if (apple) fail(409, "Esta cuenta no está vinculada con Apple");
  await tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext('delipina:users'))");
    const current = (
      await c.query("SELECT * FROM users WHERE id=$1 AND active FOR UPDATE", [
        actor.id,
      ])
    ).rows[0];
    if (!current) fail(409, "Cuenta no disponible");
    if (
      current.role === "admin" &&
      Number(
        (
          await c.query(
            "SELECT count(*) n FROM users WHERE role='admin' AND active",
          )
        ).rows[0].n,
      ) <= 1
    )
      fail(409, "Debe conservarse un administrador activo");
    await c.query(
      "UPDATE users SET active=false,deleted_at=now() WHERE id=$1",
      [actor.id],
    );
    await c.query("DELETE FROM sessions WHERE user_id=$1", [actor.id]);
    await c.query("DELETE FROM subscriptions WHERE user_id=$1", [actor.id]);
    await c.query("DELETE FROM native_push_devices WHERE user_id=$1", [
      actor.id,
    ]);
    await c.query("DELETE FROM locations WHERE courier_id=$1", [actor.id]);
    await c.query(
      "UPDATE order_schedules SET active=false,last_error='Eliminación de cuenta solicitada' WHERE client_id=$1 OR created_by=$1",
      [actor.id],
    );
    await c.query(
      "INSERT INTO audit(actor_id,action,entity_type,entity_id,details) VALUES($1,'account-deletion-requested','user',$2,$3)",
      [actor.id, actor.id, { retentionDays: 20, appleRevoked: !!actor.apple_sub }],
    );
  });
  return { ok: true, deletionRequested: true, retentionDays: 20 };
}
