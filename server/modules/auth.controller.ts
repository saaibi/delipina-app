import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Req,
  Res,
  HttpCode,
} from "@nestjs/common";
import type { Response } from "express";
import { pool, tx, fail } from "../db.js";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { verifyAppleIdentity } from "../apple-auth.js";
import { OAuth2Client } from "google-auth-library";
import {
  production,
  safeUser,
  session,
  auth,
  login,
  cents,
  text,
  notify,
  broadcast,
  createInvoice,
  orderVisible,
  applyAllocation,
} from "../domain.js";

@Controller("api")
export class AuthController {
  @Get("config")
  @HttpCode(200)
  async getConfig(@Req() req: any, @Res({ passthrough: true }) res: Response) {
    return {
      googleClientId: process.env.GOOGLE_CLIENT_ID || null,
      devAuth: !production && process.env.DEV_AUTH === "true",
      vapidPublicKey: process.env.VAPID_PUBLIC_KEY || null,
    };
  }
  @Post("auth/dev")
  @HttpCode(200)
  async postAuthDev(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (production || process.env.DEV_AUTH !== "true")
      fail(404, "No disponible");
    const u = (
      await pool.query("SELECT * FROM users WHERE email=$1 AND active", [
        req.body.email,
      ])
    ).rows[0];
    if (!u) fail(401, "Usuario demo inexistente");
    return login(res, u);
  }
  @Post("auth/google")
  @HttpCode(200)
  async postAuthGoogle(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!process.env.GOOGLE_CLIENT_ID) fail(503, "Google aún no configurado");
    const ticket = await new OAuth2Client(
      process.env.GOOGLE_CLIENT_ID,
    ).verifyIdToken({
      idToken: req.body.credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const p = ticket.getPayload();
    if (!p.email_verified || !p.sub) fail(401, "Correo no verificado");
    const email = p.email.toLowerCase();
    const u = await tx(async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [email]);
      let u = (
        await c.query(
          "SELECT * FROM users WHERE google_sub=$1 OR email=$2 FOR UPDATE",
          [p.sub, email],
        )
      ).rows[0];
      if (u) {
        if (!u.active || (u.google_sub && u.google_sub !== p.sub))
          fail(403, "Cuenta no disponible");
        if (!u.google_sub) {
          if (!email.endsWith("@gmail.com") && !p.hd)
            fail(
              403,
              "Vinculación de correo externo requiere revisión administrativa",
            );
          await c.query("UPDATE users SET google_sub=$1 WHERE id=$2", [
            p.sub,
            u.id,
          ]);
        }
      } else {
        u = (
          await c.query(
            "INSERT INTO users(id,email,name,role,google_sub) VALUES($1,$2,$3,'client',$4) RETURNING *",
            [randomUUID(), email, p.name || email, p.sub],
          )
        ).rows[0];
      }
      let avatar = null;
      if (typeof p.picture === "string" && p.picture.length < 2000) {
        try {
          const url = new URL(p.picture);
          if (
            url.protocol === "https:" &&
            (url.hostname === "googleusercontent.com" ||
              url.hostname.endsWith(".googleusercontent.com"))
          )
            avatar = url.href;
        } catch {}
      }
      u = (
        await c.query(
          "UPDATE users SET avatar_url=COALESCE($2,avatar_url) WHERE id=$1 RETURNING *",
          [u.id, avatar],
        )
      ).rows[0];
      return u;
    });
    if (
      u.role === "client_member" &&
      !(
        await pool.query(
          "SELECT id FROM users WHERE id=$1 AND role='client' AND active",
          [u.client_account_id],
        )
      ).rowCount
    )
      fail(403, "Cliente no disponible");
    return login(res, u);
  }
  @Post("auth/apple/challenge")
  @HttpCode(200)
  async appleChallenge() {
    const nonce = randomBytes(32).toString("hex");
    await pool.query(
      "DELETE FROM apple_login_challenges WHERE expires_at<=now()",
    );
    await pool.query(
      "INSERT INTO apple_login_challenges VALUES($1,now()+interval '5 minutes')",
      [nonce],
    );
    return { nonce };
  }
  @Post("auth/apple")
  @HttpCode(200)
  async postAuthApple(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { nonce, credential } = req.body || {};
    if (typeof nonce !== "string" || !/^[a-f0-9]{64}$/.test(nonce))
      fail(401, "Vuelve a iniciar el acceso con Apple");
    if (
      !(
        await pool.query(
          "SELECT 1 FROM apple_login_challenges WHERE nonce=$1 AND expires_at>now()",
          [nonce],
        )
      ).rowCount
    )
      fail(401, "El acceso con Apple expiró; intenta nuevamente");
    let identity;
    try {
      identity = await verifyAppleIdentity(credential, nonce);
    } catch {
      fail(401, "No fue posible verificar el acceso con Apple");
    }
    const u = await tx(async (c) => {
      if (
        !(
          await c.query(
            "DELETE FROM apple_login_challenges WHERE nonce=$1 AND expires_at>now() RETURNING nonce",
            [nonce],
          )
        ).rowCount
      )
        fail(401, "El acceso con Apple ya fue utilizado");
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        identity.email,
      ]);
      let user = (
        await c.query("SELECT * FROM users WHERE apple_sub=$1 FOR UPDATE", [
          identity.sub,
        ])
      ).rows[0];
      if (req.user) {
        if (user && user.id !== req.user.id)
          fail(409, "Esta cuenta de Apple ya está vinculada a otro usuario");
        const current = (
          await c.query(
            "SELECT * FROM users WHERE id=$1 AND active FOR UPDATE",
            [req.user.id],
          )
        ).rows[0];
        if (!current || current.deleted_at || current.purged_at)
          fail(403, "Cuenta no disponible");
        if (current.apple_sub && current.apple_sub !== identity.sub)
          fail(409, "Tu usuario ya tiene otra cuenta de Apple vinculada");
        user = (
          await c.query(
            "UPDATE users SET apple_sub=$2 WHERE id=$1 RETURNING *",
            [current.id, identity.sub],
          )
        ).rows[0];
      }
      if (!user) {
        if (
          (
            await c.query("SELECT id FROM users WHERE email=$1", [
              identity.email,
            ])
          ).rowCount
        )
          fail(
            409,
            "Ya existe una cuenta con ese correo. Ingresa con Google y vincula Apple desde Ajustes generales.",
          );
        const name =
          typeof req.body.name === "string"
            ? req.body.name.trim().slice(0, 120)
            : "";
        user = (
          await c.query(
            "INSERT INTO users(id,email,name,role,apple_sub) VALUES($1,$2,$3,'client',$4) RETURNING *",
            [
              randomUUID(),
              identity.email,
              name || "Cliente Apple",
              identity.sub,
            ],
          )
        ).rows[0];
      }
      if (!user.active || user.deleted_at || user.purged_at)
        fail(403, "Cuenta no disponible");
      if (
        user.role === "client_member" &&
        !(
          await c.query(
            "SELECT id FROM users WHERE id=$1 AND role='client' AND active",
            [user.client_account_id],
          )
        ).rowCount
      )
        fail(403, "Cliente no disponible");
      return user;
    });
    return login(res, u);
  }
  @Post("logout")
  @HttpCode(200)
  async postLogout(@Req() req: any, @Res({ passthrough: true }) res: Response) {
    await pool.query("DELETE FROM sessions WHERE token=$1", [
      req.cookies.session,
    ]);
    res.clearCookie("session");
    return { ok: true };
  }
  @Get("me")
  @HttpCode(200)
  async getMe(@Req() req: any, @Res({ passthrough: true }) res: Response) {
    return safeUser(auth(req));
  }
}
