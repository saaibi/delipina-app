import { Controller, Get, Post, Req, HttpCode } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { pool, tx, fail } from "../db.js";
import { auth, text, broadcast } from "../domain.js";
import { imagePayload } from "../images.js";
import { notifyRecipients } from "../notification-store.js";

const uuid = (v: unknown) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function admin(req: any) {
  const u = auth(req);
  if (u.role !== "admin")
    fail(403, "Solo administración puede enviar anuncios");
  return u;
}
const eligible =
  "active AND (client_account_id IS NULL OR EXISTS(SELECT 1 FROM users owner WHERE owner.id=users.client_account_id AND owner.active))";
const fields =
  "a.id,a.title,a.message,a.audience,a.source_id,a.created_at,a.expires_at";
@Controller("api/announcements")
export class AnnouncementsController {
  @Get("recipients") async recipients(@Req() req: any) {
    admin(req);
    return (
      await pool.query(
        `SELECT id,name,email,role FROM users WHERE ${eligible} ORDER BY name,id`,
      )
    ).rows;
  }
  @Get("history") async history(@Req() req: any) {
    admin(req);
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000)
      fail(400, "Página inválida");
    return tx(async (c) => ({
      total: Number(
        (await c.query("SELECT count(*) FROM announcements")).rows[0].count,
      ),
      rows: (
        await c.query(
          `SELECT ${fields},(SELECT count(*)::int FROM announcement_recipients r WHERE r.announcement_id=a.id) recipients,(SELECT count(*)::int FROM announcement_recipients r WHERE r.announcement_id=a.id AND closed_at IS NOT NULL) viewed FROM announcements a ORDER BY a.created_at DESC,a.id DESC LIMIT 10 OFFSET $1`,
          [(page - 1) * 10],
        )
      ).rows,
    }));
  }
  @Get("pending") async pending(@Req() req: any) {
    const u = auth(req);
    return {
      announcement:
        (
          await pool.query(
            `SELECT ${fields},'data:'||a.image_mime||';base64,'||replace(encode(a.image,'base64'),E'\n','') image_url FROM announcements a JOIN announcement_recipients r ON r.announcement_id=a.id WHERE r.user_id=$1 AND r.closed_at IS NULL AND a.expires_at>now() ORDER BY a.created_at,a.id LIMIT 1`,
            [u.id],
          )
        ).rows[0] || null,
    };
  }
  @Get(":id") async detail(@Req() req: any) {
    const u = auth(req);
    if (!uuid(req.params.id)) fail(400, "Anuncio inválido");
    const row = (
      await pool.query(
        `SELECT ${fields},'data:'||a.image_mime||';base64,'||replace(encode(a.image,'base64'),E'\n','') image_url FROM announcements a WHERE a.id=$1 AND ($2 OR a.expires_at>now() AND EXISTS(SELECT 1 FROM announcement_recipients r WHERE r.announcement_id=a.id AND r.user_id=$3))`,
        [req.params.id, u.role === "admin", u.id],
      )
    ).rows[0];
    if (!row) fail(404, "Anuncio no disponible");
    return row;
  }
  @Post(":id/close") @HttpCode(200) async close(@Req() req: any) {
    const u = auth(req);
    if (!uuid(req.params.id)) fail(400, "Anuncio inválido");
    await tx(async (c) => {
      const r = await c.query(
        "UPDATE announcement_recipients SET closed_at=COALESCE(closed_at,clock_timestamp()) WHERE announcement_id=$1 AND user_id=$2 RETURNING user_id",
        [req.params.id, u.id],
      );
      if (!r.rowCount && u.role !== "admin") fail(404, "Anuncio no disponible");
      await c.query(
        "UPDATE notifications SET read=true WHERE user_id=$1 AND module='announcements' AND target_id=$2",
        [u.id, req.params.id],
      );
    });
    await broadcast();
    return { ok: true };
  }
  @Post() @HttpCode(200) async send(@Req() req: any) {
    const u = admin(req),
      b = req.body;
    if (!uuid(b.requestKey)) fail(400, "Identificador de envío inválido");
    const result = await tx(async (c) => {
      // Serialize retries before writing either the send or its notifications.
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        u.id + ":" + b.requestKey,
      ]);
      const prior = (
        await c.query(
          "SELECT id,(SELECT count(*)::int FROM announcement_recipients r WHERE r.announcement_id=a.id) recipients FROM announcements a WHERE created_by=$1 AND request_key=$2",
          [u.id, b.requestKey],
        )
      ).rows[0];
      if (prior) return prior;
      let title,
        message,
        audience,
        selected,
        image,
        mime,
        source = null;
      if (b.sourceId) {
        if (!uuid(b.sourceId)) fail(400, "Anuncio inválido");
        const a = (
          await c.query("SELECT * FROM announcements WHERE id=$1", [b.sourceId])
        ).rows[0];
        if (!a) fail(404, "Anuncio no disponible");
        ({
          title,
          message,
          audience,
          selected_ids: selected,
          image,
          image_mime: mime,
        } = a);
        source = a.id;
      } else {
        title = text(b.title, 120);
        message = b.message ? text(b.message, 2000) : "";
        audience = b.audience;
        selected = b.selectedIds || [];
        if (!["all", "clients", "staff", "selected"].includes(audience))
          fail(400, "Selecciona los destinatarios");
        if (
          !Array.isArray(selected) ||
          selected.length > 2000 ||
          !selected.every(uuid)
        )
          fail(400, "Destinatarios inválidos");
        const photo = imagePayload(b.image);
        image = photo.data;
        mime = photo.mime;
      }
      const ids = (
        await c.query(
          `SELECT id FROM users WHERE ${eligible} AND ($1='all' OR $1='clients' AND role IN ('client','client_member') OR $1='staff' AND role NOT IN ('client','client_member') OR $1='selected' AND id=ANY($2::uuid[]))`,
          [audience, selected],
        )
      ).rows.map((r) => r.id);
      if (!ids.length)
        fail(400, "No hay destinatarios activos para este envío");
      const id = randomUUID();
      await c.query(
        "INSERT INTO announcements(id,created_by,request_key,title,message,image,image_mime,audience,selected_ids,source_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          id,
          u.id,
          b.requestKey,
          title,
          message,
          image,
          mime,
          audience,
          JSON.stringify(selected),
          source,
        ],
      );
      await c.query(
        "INSERT INTO announcement_recipients(announcement_id,user_id) SELECT $1,unnest($2::uuid[])",
        [id, ids],
      );
      await notifyRecipients(c, ids, {
        key: "announcement:" + id,
        module: "announcements",
        targetId: id,
        title: "Anuncio: " + title,
      });
      await c.query(
        "UPDATE notifications SET expires_at=(SELECT expires_at FROM announcements WHERE id=$1) WHERE module='announcements' AND target_id=$1::uuid::text",
        [id],
      );
      return { id, recipients: ids.length };
    });
    await broadcast();
    return result;
  }
}
