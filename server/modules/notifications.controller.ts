import { noticeTitle } from "../status-labels.js";
import { noticeVisibility } from "../notification-store.js";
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
export class NotificationsController {
  @Get("notifications/page")
  @HttpCode(200)
  async getNotificationPage(@Req() req: any) {
    const u = auth(req);
    if (
      req.query.filter !== undefined &&
      !["all", "unread"].includes(req.query.filter)
    )
      fail(400, "Filtro de notificaciones inválido");
    const unreadOnly = req.query.filter === "unread";
    const totals = (
      await pool.query(
        `SELECT count(*)::int AS total,count(*) FILTER (WHERE NOT n.read)::int AS unread
       FROM notifications n LEFT JOIN orders o ON o.id=n.order_id WHERE ${noticeVisibility()}`,
        [u.id, u.role],
      )
    ).rows[0];
    let after: { updatedAt: string; id: string } | null = null;
    if (req.query.cursor !== undefined) {
      try {
        if (
          typeof req.query.cursor !== "string" ||
          req.query.cursor.length > 512
        )
          throw new Error();
        after = JSON.parse(
          Buffer.from(req.query.cursor, "base64url").toString(),
        );
        if (
          !after ||
          typeof after.updatedAt !== "string" ||
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(
            after.updatedAt,
          ) ||
          !Number.isFinite(Date.parse(after.updatedAt)) ||
          typeof after.id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            after.id,
          )
        )
          throw new Error();
      } catch {
        fail(400, "Cursor de notificaciones inválido");
      }
    }
    const result = await pool.query(
      `SELECT n.*,to_char(n.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time,o.window_start,o.window_end,o.status AS current_status,(SELECT name FROM users WHERE id=o.client_id) client_name
       FROM notifications n LEFT JOIN orders o ON o.id=n.order_id
       WHERE ${noticeVisibility()} ${unreadOnly ? "AND NOT n.read" : ""} ${after ? "AND (n.updated_at,n.id)<($3::timestamptz,$4::uuid)" : ""}
       ORDER BY n.updated_at DESC,n.id DESC LIMIT 21`,
      after ? [u.id, u.role, after.updatedAt, after.id] : [u.id, u.role],
    );
    const page = result.rows.slice(0, 20);
    const last = page.at(-1);
    return {
      totals,
      rows: page.map(({ cursor_time, ...n }) => ({
        ...n,
        title: noticeTitle(n.title),
      })),
      nextCursor:
        result.rows.length > 20 && last
          ? Buffer.from(
              JSON.stringify({ updatedAt: last.cursor_time, id: last.id }),
            ).toString("base64url")
          : null,
    };
  }
  @Get("notifications")
  @HttpCode(200)
  async getNotifications(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const u = auth(req);
    return (
      await pool.query(
        `SELECT n.*,o.window_start,o.window_end,o.status AS current_status,(SELECT name FROM users WHERE id=o.client_id) client_name FROM notifications n LEFT JOIN orders o ON o.id=n.order_id WHERE ${noticeVisibility()} ORDER BY n.updated_at DESC LIMIT 100`,
        [u.id, u.role],
      )
    ).rows.map((n) => ({ ...n, title: noticeTitle(n.title) }));
  }
  @Get("notifications/counts") @HttpCode(200) async counts(@Req() req: any) {
    const u = auth(req);
    return (
      await pool.query(
        `SELECT n.module,count(*)::int AS count FROM notifications n LEFT JOIN orders o ON o.id=n.order_id WHERE ${noticeVisibility()} AND NOT n.read GROUP BY n.module`,
        [u.id, u.role],
      )
    ).rows;
  }
  @Post("notifications/:id/read") @HttpCode(200) async readOne(
    @Req() req: any,
  ) {
    const u = auth(req);
    const revision = req.body.revision;
    if (
      revision !== undefined &&
      (!Number.isSafeInteger(revision) || revision < 1)
    )
      fail(400, "Revisión inválida");
    const r = await pool.query(
      "UPDATE notifications SET read=true WHERE id=$1 AND user_id=$2 AND ($3::int IS NULL OR revision<=$3) RETURNING id,read,revision",
      [req.params.id, u.id, revision ?? null],
    );
    if (!r.rowCount) {
      const exists = await pool.query(
        "SELECT id FROM notifications WHERE id=$1 AND user_id=$2",
        [req.params.id, u.id],
      );
      if (!exists.rowCount) fail(404, "Aviso no disponible");
      return { read: false };
    }
    return r.rows[0];
  }
  @Post("notifications/:id/dismiss") @HttpCode(200) async dismiss(
    @Req() req: any,
  ) {
    const u = auth(req),
      revision = req.body.revision;
    if (!Number.isSafeInteger(revision) || revision < 1)
      fail(400, "Revisión inválida");
    const result = await pool.query(
      "UPDATE notifications SET read=true,dismissed=true WHERE id=$1 AND user_id=$2 AND revision=$3 RETURNING id,revision,read,dismissed",
      [req.params.id, u.id, revision],
    );
    if (!result.rowCount) {
      if (
        !(
          await pool.query(
            "SELECT 1 FROM notifications WHERE id=$1 AND user_id=$2",
            [req.params.id, u.id],
          )
        ).rowCount
      )
        fail(404, "Aviso no disponible");
      fail(409, "El aviso cambió. Actualiza las notificaciones.");
    }
    await broadcast();
    return result.rows[0];
  }
  @Post("notifications/read")
  @HttpCode(200)
  async postNotificationsRead(
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const u = auth(req);
    await pool.query(
      `UPDATE notifications SET read=true WHERE id IN
       (SELECT n.id FROM notifications n LEFT JOIN orders o ON o.id=n.order_id WHERE ${noticeVisibility()})`,
      [u.id, u.role],
    );
    await broadcast();
    return { ok: true };
  }
  @Delete("notifications")
  @HttpCode(200)
  async clearNotifications(@Req() req: any) {
    const u = auth(req);
    // Keep each event's identity so later status updates reuse the same notice.
    // Future/unauthorized notices and other accounts are never cleared.
    await pool.query(
      `UPDATE notifications SET read=true,dismissed=true WHERE id IN
       (SELECT n.id FROM notifications n LEFT JOIN orders o ON o.id=n.order_id WHERE ${noticeVisibility()})`,
      [u.id, u.role],
    );
    await broadcast();
    return { ok: true };
  }
  @Post("push")
  @HttpCode(200)
  async postPush(@Req() req: any, @Res({ passthrough: true }) res: Response) {
    const u = auth(req),
      b = req.body;
    if (!b.endpoint?.startsWith("https://") || !b.keys?.auth || !b.keys?.p256dh)
      fail(400, "Suscripción inválida");
    const url = new URL(b.endpoint);
    if (
      ![
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
      ].includes(url.hostname)
    )
      fail(400, "Proveedor push no admitido");
    await pool.query(
      "INSERT INTO subscriptions VALUES($1,$2,$3) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,payload=excluded.payload",
      [u.id, b.endpoint, b],
    );
    return { ok: true };
  }
  @Delete("push") @HttpCode(200) async deletePush(@Req() req: any) {
    const u = auth(req);
    await pool.query(
      "DELETE FROM subscriptions WHERE user_id=$1 AND endpoint=$2",
      [u.id, req.body.endpoint],
    );
    return { ok: true };
  }
}
