import { test, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { randomUUID, generateKeyPairSync, sign } from "node:crypto";
import { createApp } from "../dist-server/app.js";
process.env.DISABLE_AUTOMATIC_JOBS="true";
process.env.ROUTING_DISABLE_NETWORK="true";
const nest = await createApp();
await nest.init();
const app = nest.getHttpServer();
import { pool } from "../dist-server/db.js";

const origin = "http://localhost:3000";

test("Anuncios: permisos, audiencia, cierre persistente, 24 horas y reenvío idempotente", async () => {
  const admin=randomUUID(), client=randomUUID(), staff=randomUUID(), outsider=randomUUID(), inactive=randomUUID();
  const token=randomUUID(), clientToken=randomUUID(), outsideToken=randomUUID();
  for (const [id,role,active] of [[admin,'admin',true],[client,'client',true],[staff,'preparation',true],[outsider,'client',true],[inactive,'client',false]])
    await pool.query("INSERT INTO users(id,email,name,role,active) VALUES($1,$2,'Anuncios',$3,$4)",[id,id+'@announcements.test',role,active]);
  for(const [t,id] of [[token,admin],[clientToken,client],[outsideToken,outsider]]) await pool.query("INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[t,id]);
  try {
  const api=(t,method,path,body?)=>{const r=request(app)[method]('/api/announcements'+path).set('Cookie','session='+t).set('Origin',origin);return body?r.send(body):r;};
  const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/zQAAAAASUVORK5CYII=';
  const b={requestKey:randomUUID(),title:'Comunicado',message:'Horario de entregas',audience:'selected',selectedIds:[client,client,staff,inactive],image};
  assert.equal((await api(clientToken,'post','',b)).status,403);
  assert.equal((await api(clientToken,'get','/recipients')).status,403);
  assert.equal((await api(clientToken,'get','/history')).status,403);
  const sent=await api(token,'post','',b);assert.equal(sent.status,200,JSON.stringify(sent.body));assert.equal(sent.body.recipients,2);
  const id=sent.body.id;
  assert.equal((await api(token,'post','',b)).body.id,id);
  assert.equal((await pool.query("SELECT count(*)::int n FROM notifications WHERE module='announcements' AND target_id=$1",[id])).rows[0].n,2);
  const pending=await api(clientToken,'get','/pending');assert.equal(pending.body.announcement.id,id);assert.ok(pending.body.announcement.image_url.startsWith('data:image/png;base64,'));
  const lifetime=+new Date(pending.body.announcement.expires_at)-+new Date(pending.body.announcement.created_at);assert.ok(Math.abs(lifetime-86400000)<1000);
  assert.equal((await api(outsideToken,'get','/'+id)).status,404);
  assert.equal((await api(outsideToken,'post','/'+id+'/close')).status,404);
  assert.equal((await api(clientToken,'post','/'+id+'/close')).status,200);
  assert.equal((await api(clientToken,'get','/pending')).body.announcement,null);
  assert.equal((await pool.query("SELECT read FROM notifications WHERE module='announcements' AND target_id=$1 AND user_id=$2",[id,client])).rows[0].read,true);
  // Re-send creates a fresh receipt and a fresh 24-hour window, while retry stays deduplicated.
  const resend={requestKey:randomUUID(),sourceId:id};
  const again=await api(token,'post','',resend);assert.equal(again.status,200);assert.notEqual(again.body.id,id);
  assert.equal((await api(token,'post','',resend)).body.id,again.body.id);
  assert.equal((await api(clientToken,'get','/pending')).body.announcement.id,again.body.id);
  await pool.query("UPDATE announcements SET expires_at=now()-interval '1 second' WHERE id=ANY($1::uuid[])",[[id,again.body.id]]);
  await pool.query("UPDATE notifications SET expires_at=now()-interval '1 second' WHERE module='announcements' AND target_id=ANY($1::text[])",[[id,again.body.id]]);
  assert.equal((await api(clientToken,'get','/pending')).body.announcement,null);
  assert.equal((await api(clientToken,'get','/'+again.body.id)).status,404);
  const notices=await request(app).get('/api/notifications/page').set('Cookie','session='+clientToken);assert.equal(notices.body.rows.some(n=>n.module==='announcements'),false);
  assert.equal((await api(token,'get','/'+id)).status,200); // history survives expiration
  const history=await api(token,'get','/history');assert.ok(history.body.rows.some(a=>a.id===again.body.id));assert.equal(history.body.rows[0].image,undefined);
  for(const audience of ['clients','staff','all']) {
    const r=await api(token,'post','',{...b,requestKey:randomUUID(),audience});assert.equal(r.status,200,JSON.stringify(r.body));
    const ids=(await pool.query('SELECT user_id FROM announcement_recipients WHERE announcement_id=$1',[r.body.id])).rows.map(x=>x.user_id);
    assert.equal(ids.includes(client),audience!=='staff');assert.equal(ids.includes(staff),audience!=='clients');assert.equal(ids.includes(inactive),false);
  }
  assert.equal((await api(token,'post','',{...b,requestKey:randomUUID(),selectedIds:[]})).status,400);
  assert.equal((await api(token,'post','',{...b,requestKey:randomUUID(),image:'not an image'})).status,400);
  assert.equal((await api(token,'post','',{...b,requestKey:randomUUID(),selectedIds:['bad']})).status,400);
  } finally {
    const ids=(await pool.query('SELECT id::text FROM announcements WHERE created_by=$1',[admin])).rows.map(r=>r.id);
    await pool.query("DELETE FROM push_deliveries WHERE notification_id IN (SELECT id FROM notifications WHERE module='announcements' AND target_id=ANY($1::text[]))",[ids]);
    await pool.query("DELETE FROM native_push_deliveries WHERE notification_id IN (SELECT id FROM notifications WHERE module='announcements' AND target_id=ANY($1::text[]))",[ids]);
    await pool.query("DELETE FROM notifications WHERE module='announcements' AND target_id=ANY($1::text[])",[ids]);
    await pool.query('DELETE FROM announcements WHERE created_by=$1',[admin]);
    await pool.query('DELETE FROM sessions WHERE user_id=ANY($1::uuid[])',[[admin,client,staff,outsider,inactive]]);
    await pool.query('DELETE FROM audit WHERE actor_id=ANY($1::uuid[])',[[admin,client,staff,outsider,inactive]]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[admin,client,staff,outsider,inactive]]);
  }

});

test("Notificaciones: páginas de 20, cursor estable y aislamiento de usuario", async () => {
  const id = randomUUID(), other = randomUUID(), token = randomUUID();
  await pool.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Paginación','client'),($3,$4,'Otro','client')", [id,id+'@paging.test',other,other+'@paging.test']);
  await pool.query("INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [token,id]);
  const ids = Array.from({length:45},()=>randomUUID()).sort().reverse();
  for(const notice of ids) await pool.query("INSERT INTO notifications(id,user_id,event_key,title,module,updated_at) VALUES($1,$2,$1::uuid::text,'Aviso de prueba','orders','2026-01-01T12:00:00.123456Z')",[notice,id]);
  await pool.query("INSERT INTO notifications(id,user_id,event_key,title,module) VALUES($1,$2,$1::uuid::text,'Privado','orders')",[randomUUID(),other]);
  await pool.query("INSERT INTO notifications(id,user_id,event_key,title,module,dismissed,available_at) VALUES($1,$3,$1::uuid::text,'Oculto','orders',true,now()),($2,$3,$2::uuid::text,'Futuro','orders',false,now()+interval '1 day')",[randomUUID(),randomUUID(),id]);
  const page=(cursor?:string)=>request(app).get('/api/notifications/page'+(cursor?'?cursor='+encodeURIComponent(cursor):'')).set('Cookie','session='+token);
  assert.equal((await request(app).get('/api/notifications/page')).status,401);
  const first=await page(); assert.equal(first.status,200,JSON.stringify(first.body)); assert.equal(first.body.rows.length,20); assert.ok(first.body.nextCursor);
  assert.deepEqual(first.body.rows.map(n=>n.id),ids.slice(0,20));
  // Dismissing an item on the prior page must not shift/skip the next page.
  await pool.query('UPDATE notifications SET dismissed=true WHERE id=$1',[ids[0]]);
  const second=await page(first.body.nextCursor); assert.equal(second.body.rows.length,20);
  assert.deepEqual(second.body.rows.map(n=>n.id),ids.slice(20,40));
  const third=await page(second.body.nextCursor); assert.equal(third.body.rows.length,5); assert.equal(third.body.nextCursor,null);
  assert.deepEqual(third.body.rows.map(n=>n.id),ids.slice(40));
  assert.equal(new Set([...first.body.rows,...second.body.rows,...third.body.rows].map(n=>n.id)).size,45);
  assert.equal((await page('invalid')).status,400);
  assert.equal((await page(Buffer.from(JSON.stringify({updatedAt:'2026-01-01T12:00:00.123456Z',id:'invalid'})).toString('base64url'))).status,400);
  assert.equal((await request(app).get('/api/notifications').set('Cookie','session='+token)).status,200);
});
test("Notificaciones: contadores globales, filtro sin leer y acciones masivas aisladas", async () => {
  const id = randomUUID(), other = randomUUID(), token = randomUUID();
  await pool.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Avisos','client'),($3,$4,'Privado','client')", [id,id+'@notice.test',other,other+'@notice.test']);
  await pool.query("INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [token,id]);
  const ids = Array.from({length:45},()=>randomUUID()).sort().reverse();
  for (let i=0;i<ids.length;i++) await pool.query("INSERT INTO notifications(id,user_id,event_key,title,module,read,updated_at) VALUES($1,$2,$1::uuid::text,'Prueba','orders',$3,'2026-01-01T12:00:00.123456Z')", [ids[i],id,i<30]);
  const future=randomUUID(), hidden=randomUUID(), privateId=randomUUID();
  await pool.query("INSERT INTO notifications(id,user_id,event_key,title,module,available_at,dismissed) VALUES($1,$4,$1::uuid::text,'Futuro','orders',now()+interval '1 day',false),($2,$4,$2::uuid::text,'Oculto','orders',now(),true),($3,$5,$3::uuid::text,'Privado','orders',now(),false)", [future,hidden,privateId,id,other]);
  const api=(method,path)=>request(app)[method]('/api'+path).set('Cookie','session='+token).set('Origin',origin);
  const first=await api('get','/notifications/page');
  assert.equal(first.status,200); assert.equal(first.body.rows.length,20);
  assert.deepEqual(first.body.totals,{total:45,unread:15});
  // Unread items beyond page one must still be found and counted server-side.
  const unread=await api('get','/notifications/page?filter=unread');
  assert.deepEqual(unread.body.rows.map(n=>n.id),ids.slice(30));
  assert.equal(unread.body.nextCursor,null); assert.deepEqual(unread.body.totals,first.body.totals);
  assert.equal((await api('get','/notifications/page?filter=invalid')).status,400);
  assert.equal((await request(app).delete('/api/notifications').set('Origin',origin)).status,401);
  assert.equal((await api('post','/notifications/read').send({})).status,200);
  assert.deepEqual((await api('get','/notifications/page?filter=unread')).body.totals,{total:45,unread:0});
  assert.equal((await pool.query('SELECT read FROM notifications WHERE id=$1',[future])).rows[0].read,false);
  assert.equal((await api('delete','/notifications').send({})).status,200);
  const cleared=await api('get','/notifications/page');
  assert.deepEqual(cleared.body.totals,{total:0,unread:0}); assert.equal(cleared.body.rows.length,0);
  assert.equal((await pool.query('SELECT dismissed FROM notifications WHERE id=$1',[privateId])).rows[0].dismissed,false);
  assert.equal((await pool.query('SELECT dismissed FROM notifications WHERE id=$1',[future])).rows[0].dismissed,false);
  assert.equal((await pool.query('SELECT count(*)::int AS total FROM notifications WHERE id=ANY($1::uuid[])',[ids])).rows[0].total,45);
  // A later event revision can resurface without duplicating its identity.
  await pool.query('UPDATE notifications SET dismissed=false,read=false,revision=revision+1,updated_at=clock_timestamp() WHERE id=$1',[ids[0]]);
  const renewed=await api('get','/notifications/page?filter=unread');
  assert.equal(renewed.body.rows[0].id,ids[0]); assert.deepEqual(renewed.body.totals,{total:1,unread:1});
});
const users: Record<string, any> = {};
async function login(role) {
  const r = await request(app)
    .post("/api/auth/dev")
    .set("Origin", origin)
    .send({ email: role + "@demo.test" });
  assert.equal(r.status, 200);
  users[role] = { ...r.body, cookie: r.headers["set-cookie"][0].split(";")[0] };
}
const testProof="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jSXkAAAAASUVORK5CYII=";
const call = (role, method, path, body, key) => {
  if(role.startsWith("courier") && method==="post" && path==="/payments" && body && body.receiptPhoto===undefined)body={...body,receiptPhoto:testProof};
  let r = request(app)
    [method]("/api" + path)
    .set("Origin", origin)
    .set("Cookie", users[role].cookie);
  if (key) r = r.set("Idempotency-Key", key);
  return r.send(body);
};
let body, order;
test("Flujo, permisos, crédito, abonos, sincronización y toma concurrente", async () => {
  for (const r of ["admin", "client", "courier", "preparation"]) await login(r);
  const branches = await call("client", "get", "/branches");
  const products = await call("client", "get", "/products");
  const start = new Date(new Date().toLocaleDateString("en-CA", {timeZone:"America/Bogota"})+"T12:00:00Z");
  start.setUTCDate(start.getUTCDate() + 2);
  start.setUTCHours(15, 0, 0, 0);
  body = {
    branchId: branches.body[0].id,
    start: start.toISOString(),
    end: new Date(+start + 3600000).toISOString(),
    credit: true,
    items: [
      {
        productId: products.body.find(
          (p) => p.name === "Entera" && p.unit === "kg",
        ).id,
        quantity: 1,
      },
    ],
  };
  assert.equal(
    (await call("client", "post", "/products", { name: "x" })).status,
    403,
  );
  assert.equal((await request(app).get("/api/orders")).status, 401);
  assert.equal(
    (await request(app).get("/api/config")).headers[
      "cross-origin-opener-policy"
    ],
    "same-origin-allow-popups",
  );
  const key = randomUUID(),
    created = await call("client", "post", "/orders", body, key);
  assert.equal(created.status, 200, JSON.stringify(created.body));
  order = created.body;
  assert.equal(order.status, "pending");
  const replay = await call("client", "post", "/orders", body, key);
  assert.equal(replay.body.id, order.id);
  assert.equal(
    (
      await call(
        "client",
        "post",
        "/orders",
        { ...body, notes: "changed" },
        key,
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await call("preparation", "post", `/orders/${order.id}/action`, {
        action: "confirm",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("courier", "post", `/orders/${order.id}/action`, {
        action: "take",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("admin", "post", `/orders/${order.id}/action`, {
        action: "confirm",
      })
    ).status,
    200,
  );
  const takes = await Promise.all([
    call("courier", "post", `/orders/${order.id}/action`, { action: "take" }),
    call("courier", "post", `/orders/${order.id}/action`, { action: "take" }),
  ]);
  assert.deepEqual(takes.map((r) => r.status).sort(), [403, 403]);
  assert.equal((await call("admin","post",`/orders/${order.id}/action`,{action:"assign",courierId:users.courier.id})).status,200);
  const prepOrders = (await call("preparation", "get", "/orders")).body;
  const po = prepOrders.find((o) => o.id === order.id);
  assert.ok(!("total" in po));
  assert.ok(!("courier_id" in po));
  assert.ok(!("price" in po.items[0]));
  for (const [role, action] of [
    ["preparation", "prepare"],
    ["preparation", "ready"],
    ["admin", "depart"],
    ["courier", "deliver"],
  ])
    assert.equal(
      (await call(role, "post", `/orders/${order.id}/action`, { action }))
        .status,
      200,
    );
  assert.equal(
    (
      await call("courier", "post", `/orders/${order.id}/action`, {
        action: "deliver",
      })
    ).status,
    409,
  );
  const inv = (await call("client", "get", "/invoices")).body.find(
    (i) => i.order_id === order.id,
  );
  const amount = Math.floor(Number(inv.balance) / 2);
  const payBody = {
    clientId: users.client.id,
    method: "nequi",
    amount,
    allocations: [{ invoiceId: inv.id, amount }],
  };
  const pk = randomUUID();
  const pay = await call("courier", "post", "/payments", payBody, pk);
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  assert.equal(
    (await call("courier", "post", "/payments", payBody, pk)).body.id,
    pay.body.id,
  );
  assert.equal(
    (await call("client", "get", "/invoices")).body.find((i) => i.id === inv.id)
      .balance,
    inv.balance,
  );
  assert.equal(
    (await call("courier", "post", `/payments/${pay.body.id}/verify`)).status,
    403,
  );
  assert.equal(
    (await call("admin", "post", `/payments/${pay.body.id}/verify`)).status,
    200,
  );
  assert.equal(
    Number(
      (await call("client", "get", "/invoices")).body.find(
        (i) => i.id === inv.id,
      ).balance,
    ),
    Number(inv.balance) - amount,
  );
  const remaining = Number(inv.balance) - amount;
  const cash = {
    ...payBody,
    method: "cash",
    amount: remaining,
    allocations: [{ invoiceId: inv.id, amount: remaining }],
  };
  const results = await Promise.all([
    call("courier", "post", "/payments", cash, randomUUID()),
    call("courier", "post", "/payments", cash, randomUUID()),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  // Separate client cannot see another client's notifications or orders.
  const otherId = randomUUID();
  await pool.query(
    "INSERT INTO users(id,email,name,role) VALUES($1,$2,'Otro cliente','client')",
    [otherId, otherId + "@demo.test"],
  );
  const token = randomUUID();
  await pool.query(
    "INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",
    [token, otherId],
  );
  const other = await request(app)
    .get("/api/orders")
    .set("Cookie", "session=" + token);
  assert.equal(other.body.length, 0);
  const notices = await request(app)
    .get("/api/notifications")
    .set("Cookie", "session=" + token);
  assert.equal(notices.body.length, 0);
  // Credit row lock serializes simultaneous confirmations.
  const price = Number(
    products.body.find((p) => p.id === body.items[0].productId).price,
  );
  const before = (
    await pool.query("SELECT credit_used FROM users WHERE id=$1", [
      users.client.id,
    ])
  ).rows[0];
  await pool.query("UPDATE users SET credit_limit=credit_used+$2 WHERE id=$1", [
    users.client.id,
    price,
  ]);
  const pending = await Promise.all([
    call("client", "post", "/orders", body, randomUUID()),
    call("client", "post", "/orders", body, randomUUID()),
  ]);
  const confirmations = await Promise.all(
    pending.map((r) =>
      call("admin", "post", `/orders/${r.body.id}/action`, {
        action: "confirm",
      }),
    ),
  );
  assert.deepEqual(confirmations.map((r) => r.status).sort(), [200, 409]);
  await pool.query("UPDATE users SET credit_limit=10000000 WHERE id=$1", [
    users.client.id,
  ]);
});
test("Migraciones aisladas conservan estructura y datos de otros schemas", async () => {
  const { migrate } = await import("../dist-server/migrate.js");
  const probe = "delipina_probe_" + randomUUID().replaceAll("-", "");
  const other = "playita_probe_" + randomUUID().replaceAll("-", "");
  await pool.query(`CREATE SCHEMA "${other}"`);
  await pool.query(
    `CREATE TABLE "${other}".users(id integer PRIMARY KEY,label text)`,
  );
  await pool.query(`INSERT INTO "${other}".users VALUES(1,'conservar')`);
  const original = (await pool.query("SELECT count(*)::int AS n FROM users"))
    .rows[0].n;
  try {
    const result = await migrate(probe);
    assert.equal(result.externalStructureUnchanged, true);
    assert.deepEqual(
      (await pool.query(`SELECT * FROM "${other}".users`)).rows,
      [{ id: 1, label: "conservar" }],
    );
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM users")).rows[0].n,
      original,
    );
  } finally {
    await pool.query(`DROP SCHEMA IF EXISTS "${probe}" CASCADE`);
    await pool.query(`DROP SCHEMA IF EXISTS "${other}" CASCADE`);
  }
});
test("Administración edita, elimina y restaura usuarios; cliente no puede modificar accesos", async () => {
  const email = randomUUID() + "@demo.test";
  const created = await call("admin", "post", "/users", {
    name: "Usuario para prueba",
    email,
    role: "client",
    creditLimit: 0,
  });
  assert.equal(created.status, 200);
  const id = created.body.id;
  assert.equal(
    (await call("client", "patch", "/users/" + id, { name: "No permitido" }))
      .status,
    403,
  );
  assert.equal(
    (
      await call("admin", "patch", "/users/" + id, {
        name: "Nombre actualizado",
        email,
        role: "courier",
        active: true,
      })
    ).status,
    200,
  );
  assert.equal(
    (await call("admin", "delete", "/users/" + users.admin.id)).status,
    409,
  );
  assert.equal((await call("admin", "delete", "/users/" + id)).status, 200);
  const archived = (await call("admin", "get", "/users")).body.find(
    (u) => u.id === id,
  );
  assert.equal(archived.active, false);
  assert.ok(archived.deleted_at);
  assert.equal(
    (
      await call("admin", "patch", "/users/" + id, {
        active: true,
        restore: true,
      })
    ).status,
    200,
  );
});
test("Catálogo editable conserva referencia visual y permisos", async () => {
  const r = await call("admin", "post", "/products", {
    name: "Presentación de prueba",
    presentation: "Bolsa de prueba",
    unit: "kg",
    price: 120000,
    image_key: "trozos",
  });
  assert.equal(r.status, 200);
  assert.equal(
    (
      await call("client", "patch", "/products/" + r.body.id, {
        ...r.body,
        price: 1000,
      })
    ).status,
    403,
  );
  const updated = await call("admin", "patch", "/products/" + r.body.id, {
    ...r.body,
    name: "Presentación actualizada",
    price: 140000,
    active: false,
    image_key: "picada",
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.image_key, "picada");
  assert.equal(updated.body.active, false);
});
test("Cierre automático conserva historia, saldos y pedidos futuros", async () => {
  const current = (await call("admin", "get", "/business-day")).body;
  const day = (
    await pool.query("SELECT to_char((now() AT TIME ZONE 'America/Bogota')::date-1,'YYYY-MM-DD') AS day")
  ).rows[0].day;
  const oldBalance = (
    await pool.query("SELECT sum(balance) AS n FROM invoices")
  ).rows[0].n;
  await pool.query(
    "INSERT INTO business_days(day,cutoff_at) VALUES($1,now()-interval '1 hour') ON CONFLICT(day) DO UPDATE SET cutoff_at=excluded.cutoff_at,closed_at=NULL",
    [day],
  );
  await pool.query("INSERT INTO orders(id,client_id,branch_id,window_start,window_end,total,status,operation_day) VALUES($1,$2,$3,($4::date+time '06:00') AT TIME ZONE 'America/Bogota',($4::date+time '07:00') AT TIME ZONE 'America/Bogota',0,'cancelled',$4)",[randomUUID(),users.client.id,body.branchId,day]);
  const closed = await call("admin", "get", "/business-days");
  assert.equal(closed.status, 200);
  const row = closed.body.find((r) => r.day === day);
  assert.equal(row.automatic, true);
  assert.ok(row.closed_at);
  const repeat = await call("admin", "get", "/business-days");
  assert.deepEqual(repeat.body.find((r) => r.day === day).summary, row.summary);
  assert.equal(
    (await pool.query("SELECT sum(balance) AS n FROM invoices")).rows[0].n,
    oldBalance,
  );
  assert.equal(
    (await call("client", "post", "/orders", body, randomUUID())).status,
    200,
  );
  assert.equal(
    (await call("client", "post", "/business-day/close", { day: current.day }))
      .status,
    403,
  );
});
test("Avisos actualizan un único registro por pedido y respetan la revisión y el propietario", async () => {
  const created = await call("client", "post", "/orders", body, randomUUID());
  assert.equal(created.status, 200);
  const notices = await call("admin", "get", "/notifications");
  const n = notices.body.find((n) => n.order_id === created.body.id);
  assert.ok(n);
  assert.equal(
    (
      await call("admin", "post", "/notifications/" + n.id + "/read", {
        revision: n.revision,
      })
    ).body.read,
    true,
  );
  assert.equal(
    (await call("client", "post", "/notifications/" + n.id + "/read", {}))
      .status,
    404,
  );
  assert.equal(
    (
      await call("admin", "post", "/orders/" + created.body.id + "/action", {
        action: "confirm",
      })
    ).status,
    200,
  );
  const updates = (await call("admin", "get", "/notifications")).body.filter(
    (n) => n.order_id === created.body.id,
  );
  assert.equal(updates.length, 1);
  const confirmed=updates[0];assert.equal(confirmed.id,n.id);assert.equal(confirmed.status,"confirmed");assert.equal(confirmed.read,false);assert.ok(confirmed.revision>n.revision);
  assert.equal((await call("admin","post","/notifications/"+n.id+"/read",{revision:n.revision})).body.read,false);
  assert.ok(confirmed.client_name);assert.ok(confirmed.window_start);assert.ok(confirmed.window_end);
  const counts = (await call("admin", "get", "/notifications/counts")).body;
  assert.ok(counts.find((n) => n.module === "orders").count > 0);
  assert.equal(
    (await call("client", "get", "/orders/" + created.body.id)).status,
    200,
  );
  assert.equal((await call("client", "get", "/analytics")).status, 403);
  assert.equal((await call("admin", "get", "/analytics")).status, 200);
});
test("Abono general distribuye a facturas antiguas y conserva idempotencia", async () => {
  const balance = Number(
    (
      await pool.query(
        "SELECT sum(balance) AS n FROM invoices WHERE client_id=$1",
        [users.client.id],
      )
    ).rows[0].n,
  );
  assert.ok(balance > 0);
  const key = randomUUID(),
    payload = { clientId: users.client.id, method: "cash", amount: 1 };
  const paid = await call("admin", "post", "/payments", payload, key);
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  assert.equal(paid.body.appliedOrders, 1);
  const replay = await call("admin", "post", "/payments", payload, key);
  assert.equal(replay.body.id, paid.body.id);
  assert.equal(
    Number(
      (
        await pool.query(
          "SELECT sum(balance) AS n FROM invoices WHERE client_id=$1",
          [users.client.id],
        )
      ).rows[0].n,
    ),
    balance - 1,
  );
  const over = await call(
    "admin",
    "post",
    "/payments",
    { ...payload, amount: balance + 1 },
    randomUUID(),
  );
  assert.equal(over.status, 409);
});
test("Horario semanal y anticipación se validan en el servidor", async () => {
  const previous = (await call("admin", "get", "/settings")).body;
  const week = Object.fromEntries(
    Array.from({ length: 7 }, (_, i) => [
      i + 1,
      { enabled: true, open: "06:00", close: "18:00", leadHours: 2 },
    ]),
  );
  const weekday = Number(
    (
      await pool.query(
        "SELECT EXTRACT(ISODOW FROM $1::timestamptz AT TIME ZONE 'America/Bogota') AS n",
        [body.start],
      )
    ).rows[0].n,
  );
  try {
    week[weekday] = { enabled: false, open: "06:00", close: "18:00" };
    assert.equal(
      (
        await call("admin", "put", "/settings", {
          ...previous,
          weeklySchedule: week,
        })
      ).status,
      200,
    );
    const disabledDay = await call(
      "client",
      "post",
      "/orders",
      body,
      randomUUID(),
    );
    assert.equal(disabledDay.status, 200);
    assert.ok(+new Date(disabledDay.body.window_start) > +new Date(body.start));
    week[weekday].enabled = true;
    week[weekday].leadHours = 200;
    assert.equal(
      (
        await call("admin", "put", "/settings", {
          ...previous,
          leadHours: 200,
          weeklySchedule: week,
        })
      ).status,
      200,
    );
    const leadShift = await call(
      "client",
      "post",
      "/orders",
      body,
      randomUUID(),
    );
    assert.equal(leadShift.status, 200);
    assert.ok(+new Date(leadShift.body.window_start) > +new Date(body.start));
    const other = new Date(body.start);
    other.setUTCDate(other.getUTCDate() + 1);
    const allowed = await call(
      "client",
      "post",
      "/orders",
      {
        ...body,
        start: other.toISOString(),
        end: new Date(+other + 3600000).toISOString(),
      },
      randomUUID(),
    );
    assert.equal(allowed.status, 200, JSON.stringify(allowed.body));
  } finally {
    await call("admin", "put", "/settings", previous);
  }
});
test("Fotos de productos genéricos se guardan con permisos y tipo de imagen", async () => {
  const product = await call("admin", "post", "/products", {
    name: "Panela",
    presentation: "500 g",
    unit: "pack",
    price: 300000,
  });
  assert.equal(product.status, 200);
  const data =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jSXkAAAAASUVORK5CYII=";
  assert.equal(
    (
      await call("client", "post", "/products/" + product.body.id + "/photo", {
        data,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("admin", "post", "/products/" + product.body.id + "/photo", {
        data: "text",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await call("admin", "post", "/products/" + product.body.id + "/photo", {
        data,
      })
    ).status,
    200,
  );
  const image = await call(
    "client",
    "get",
    "/products/" + product.body.id + "/photo",
  );
  assert.equal(image.status, 200);
  assert.match(image.headers["content-type"], /image\/png/);
  const listed = (await call("client", "get", "/products")).body.find(
    (p) => p.id === product.body.id,
  );
  assert.equal(listed.has_image, true);
});
test("Administrador de planta crea pedidos para revisión y no administra accesos ni cartera", async () => {
  await login("plant_admin");
  const people = await call("plant_admin", "get", "/users");
  assert.equal(people.status, 200);
  assert.ok(people.body.length);
  assert.ok(
    people.body.every(
      (u) => u.role === "client" && !("email" in u) && !("credit_limit" in u),
    ),
  );
  assert.equal((await call("plant_admin", "get", "/branches")).status, 200);
  assert.equal((await call("plant_admin", "get", "/invoices")).status, 403);
  assert.equal(
    (
      await call("plant_admin", "post", "/users", {
        name: "No",
        email: "no@test.test",
        role: "admin",
      })
    ).status,
    403,
  );
  assert.equal(
    (await call("preparation", "post", "/orders", body, randomUUID())).status,
    403,
  );
  const created = await call(
    "plant_admin",
    "post",
    "/orders",
    { ...body, clientId: users.client.id, credit: false },
    randomUUID(),
  );
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.status, "pending");
  assert.equal(
    (
      await call(
        "plant_admin",
        "post",
        "/orders/" + created.body.id + "/action",
        { action: "confirm" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call("admin", "post", "/orders/" + created.body.id + "/action", {
        action: "confirm",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await call(
        "plant_admin",
        "post",
        "/orders/" + created.body.id + "/action",
        { action: "prepare" },
      )
    ).status,
    200,
  );
});
test("Libra, kilo y arroba conservan precio independiente y unidad en el pedido", async () => {
  const items = [];
  let total = 0;
  for (const [unit, price, quantity] of [
    ["lb", 250000, 2],
    ["kg", 500000, 1.25],
    ["arroba", 6000000, 0.5],
  ] as const) {
    const p = await call("admin", "post", "/products", {
      name: "Unidad de prueba",
      presentation: "Venta por " + unit,
      unit,
      price,
    });
    assert.equal(p.status, 200);
    items.push({ productId: p.body.id, quantity });
    total += Math.round(price * quantity);
  }
  const created = await call(
    "client",
    "post",
    "/orders",
    { ...body, credit: false, items },
    randomUUID(),
  );
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(Number(created.body.total), total);
  const saved = await call("client", "get", "/orders/" + created.body.id);
  assert.ok(saved.body.items.some((i) => i.name.includes("libra")));
  assert.ok(saved.body.items.some((i) => i.name.includes("arroba")));
  const cfg = (await call("admin", "get", "/settings")).body;
  assert.equal(Object.keys(cfg.weeklySchedule).length, 7);
  assert.ok(
    Object.values(cfg.weeklySchedule).every((d: any) =>
      Number.isFinite(d.leadHours),
    ),
  );
});
test("Precios por cliente se guardan desde el catálogo en una transacción y pueden volver al general", async () => {
  const catalog = (
    await call("admin", "get", "/products?clientId=" + users.client.id)
  ).body;
  const selected = catalog
    .filter((p) => p.active && p.name === "Entera")
    .slice(0, 2);
  assert.equal(selected.length, 2);
  const changes = selected.map((p, i) => ({
    productId: p.id,
    price: 123400 + i * 100,
  }));
  assert.equal(
    (
      await call("plant_admin", "put", "/prices", {
        clientId: users.client.id,
        prices: changes,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await call("admin", "put", "/prices", {
        clientId: users.client.id,
        prices: changes,
      })
    ).status,
    200,
  );
  let priced = (await call("client", "get", "/products")).body;
  for (const change of changes) {
    const p = priced.find((p) => p.id === change.productId);
    assert.equal(Number(p.price), change.price);
    assert.equal(Number(p.special_price), change.price);
    assert.ok(p.base_price);
  }
  const invalid = await call("admin", "put", "/prices", {
    clientId: users.client.id,
    prices: [
      { productId: selected[0].id, price: 999999 },
      { productId: randomUUID(), price: 1 },
    ],
  });
  assert.equal(invalid.status, 400);
  assert.equal(
    Number(
      (await call("client", "get", "/products")).body.find(
        (p) => p.id === selected[0].id,
      ).price,
    ),
    changes[0].price,
  );
  const input = {
    ...body,
    credit: false,
    items: [{ productId: selected[0].id, quantity: 1 }],
  };
  const created = await call("client", "post", "/orders", input, randomUUID());
  assert.equal(created.status, 200);
  assert.equal(
    (
      await call("admin", "put", "/prices", {
        clientId: users.client.id,
        prices: changes.map((p) => ({ ...p, price: null })),
      })
    ).status,
    200,
  );
  priced = (await call("client", "get", "/products")).body;
  assert.equal(priced.find((p) => p.id === selected[0].id).special_price, null);
  assert.equal(
    Number(
      (await call("client", "get", "/orders/" + created.body.id)).body.items[0]
        .price,
    ),
    changes[0].price,
  );
});
test("Módulos personalizados se aplican también en servidor y se revocan en sesiones",async()=>{
 const user=await call('admin','post','/users',{name:'Custom',email:'custom@demo.test',role:'custom',permissions:['orders','plant']});assert.equal(user.status,409); // Semilla de revisión
 await login('custom');assert.equal((await call('custom','get','/users')).status,200);assert.equal((await call('custom','get','/analytics')).status,403);assert.equal((await call('custom','get','/credit-accounts')).status,403);
 const created=await call('custom','post','/orders',{...body,clientId:users.client.id,credit:false},randomUUID());assert.equal(created.status,200);assert.equal(created.body.status,'pending');
 assert.equal((await call('admin','patch','/users/'+users.custom.id,{permissions:['analytics']})).status,200);assert.equal((await call('custom','get','/orders')).status,401);await login('custom');assert.equal((await call('custom','get','/orders')).status,403);assert.equal((await call('custom','get','/analytics')).status,200);
 await call('admin','patch','/users/'+users.custom.id,{permissions:['orders','plant']});await login('custom');
});
test("Gestores de cliente: asociación, cartera opcional y desactivación sin acceso cruzado",async()=>{
 const owner=await call('admin','post','/users',{name:'Cliente titular',email:'owner@demo.test',role:'client'});assert.equal(owner.status,200);await login('owner');const branch=await call('owner','post','/branches',{address:'Sucursal de prueba',city:'Bogotá'});assert.equal(branch.status,200);
 const member=await call('owner','post','/client-members',{name:'Gestor',email:'delegate@demo.test',canViewPortfolio:false,role:'admin'});assert.equal(member.status,200);await login('delegate');assert.equal(users.delegate.role,'client_member');assert.equal(users.delegate.clientId,users.owner.id);
 assert.equal((await call('delegate','get','/branches')).body[0].id,branch.body.id);assert.equal((await call('delegate','get','/invoices')).status,403);assert.equal((await call('delegate','post','/client-members',{name:'No',email:'not@demo.test'})).status,403);
 const cash=await call('delegate','post','/orders',{...body,branchId:branch.body.id,clientId:users.client.id,credit:false,paymentMethod:'cash'},randomUUID());assert.equal(cash.status,400);
 const order=await call('delegate','post','/orders',{...body,branchId:branch.body.id,clientId:users.client.id,credit:false,paymentMethod:'online'},randomUUID());assert.equal(order.status,200,JSON.stringify(order.body));assert.equal(order.body.client_id,users.owner.id);
 assert.equal((await call('client','get','/orders/'+order.body.id)).status,404);
 assert.equal((await call('owner','patch','/client-members/'+member.body.id,{canViewPortfolio:true})).status,200);assert.equal((await call('delegate','get','/credit-accounts')).status,401);await login('delegate');assert.equal((await call('delegate','get','/credit-accounts')).status,200);
 assert.equal((await call('client','patch','/client-members/'+member.body.id,{active:false})).status,404);assert.equal((await call('owner','patch','/client-members/'+member.body.id,{active:false})).status,200);assert.equal((await call('delegate','get','/orders')).status,401);
});
test("Producto con n presentaciones conserva variantes históricas al editar y desactivar",async()=>{
 const group=await call('admin','post','/product-groups',{name:'Salsa de prueba',presentations:[{label:'Frasco',units:[{unit:'pack',price:100000}]},{label:'Bolsa',units:[{unit:'kg',price:200000},{unit:'lb',price:110000}]}]});assert.equal(group.status,200,JSON.stringify(group.body));
 const got=await call('admin','get','/product-groups/'+group.body.id);assert.equal(got.body.variants.length,3);const variant=got.body.variants.find(v=>v.presentation==='Frasco');const created=await call('client','post','/orders',{...body,credit:false,items:[{productId:variant.id,quantity:1}]},randomUUID());assert.equal(created.status,200);
 const saved=await call('admin','put','/product-groups/'+group.body.id,{name:'Salsa nueva',presentations:[{label:'Bolsa',units:got.body.variants.filter(v=>v.presentation==='Bolsa').map(v=>({id:v.id,unit:v.unit,price:Number(v.price)}))}]});assert.equal(saved.status,200);assert.equal((await call('client','post','/orders',{...body,credit:false,items:[{productId:variant.id,quantity:1}]},randomUUID())).status,400);assert.equal(Number((await call('client','get','/orders/'+created.body.id)).body.items[0].price),100000);
 assert.equal((await call('admin','get','/audit?page=0&pageSize=2')).body.rows.length,2);assert.equal((await call('client','get','/audit?page=0')).status,403);assert.ok((await call('admin','get','/business-days?page=0&pageSize=2')).body.total>=0);
});
test("Frecuencia diaria espera la apertura de su fecha y genera una sola repetición",async()=>{
 const sourceDay=String(body.start).slice(0,10),payload={...body,credit:false,start:sourceDay+'T07:00:00-05:00',end:sourceDay+'T15:00:00-05:00',recurrence:{enabled:true,frequency:'days',intervalDays:1,weekdays:[]}};
 const created=await call('client','post','/orders',payload,randomUUID());assert.equal(created.status,200,JSON.stringify(created.body));
 const schedule=(await call('client','get','/schedules')).body.find(s=>s.source_order_id===created.body.id);assert.ok(schedule);
 const day=String(schedule.next_day).slice(0,10),{ensureRecurrences}=await import('../dist-server/recurrence.js'),originalNow=Date.now;
 const prior=(await call('admin','get','/settings')).body;
 try{
 const week=Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,{enabled:true,open:'06:00',close:'18:00',leadHours:2}]));
 await pool.query('UPDATE settings SET data=data||$1::jsonb WHERE id=1',[JSON.stringify({weeklySchedule:week})]);
 await ensureRecurrences();assert.equal((await pool.query('SELECT count(*)::int n FROM schedule_runs WHERE schedule_id=$1',[schedule.id])).rows[0].n,0);
 Date.now=()=>+new Date(day+'T05:59:00-05:00');await ensureRecurrences();assert.equal((await pool.query('SELECT count(*)::int n FROM schedule_runs WHERE schedule_id=$1',[schedule.id])).rows[0].n,0);
 Date.now=()=>+new Date(day+'T06:00:00-05:00');await Promise.all([ensureRecurrences(),ensureRecurrences()]);await ensureRecurrences();
 const runs=(await pool.query("SELECT * FROM schedule_runs WHERE schedule_id=$1 AND status='created'",[schedule.id])).rows;assert.equal(runs.length,1);assert.ok(runs[0].order_id);
 const made=(await pool.query('SELECT * FROM orders WHERE id=$1',[runs[0].order_id])).rows[0];assert.equal(made.status,'pending');assert.equal(new Date(made.window_start).toISOString(),new Date(day+'T07:00:00-05:00').toISOString());
 assert.equal((await call('admin','get','/notifications')).body.find(n=>n.order_id===runs[0].order_id).title,'Pedido por frecuencia');
 assert.equal((await call('owner','patch','/schedules/'+schedule.id,{active:false})).status,404);assert.equal((await call('client','patch','/schedules/'+schedule.id,{active:false})).status,200);
 const count=(await pool.query('SELECT count(*)::int n FROM orders')).rows[0].n;await ensureRecurrences();assert.equal((await pool.query('SELECT count(*)::int n FROM orders')).rows[0].n,count);
 }finally{Date.now=originalNow;await pool.query('UPDATE settings SET data=$1 WHERE id=1',[prior]);}
});
test("Jornada contable espera envío y confirmación de todos los cuadres",async()=>{
 const day=(await pool.query("SELECT to_char((now() AT TIME ZONE 'America/Bogota')::date-1,'YYYY-MM-DD') AS day")).rows[0].day;
 await pool.query("INSERT INTO business_days(day,cutoff_at,intake_closed_at) VALUES($1,now()-interval '1 day',now()-interval '1 day') ON CONFLICT(day) DO UPDATE SET closed_at=NULL,intake_closed_at=excluded.intake_closed_at",[day]);
 const id=randomUUID();await pool.query("INSERT INTO orders(id,client_id,branch_id,status,courier_id,delivered_by,window_start,window_end,total,credit,operation_day,delivered_at,sale_day) VALUES($1,$2,$3,'delivered',$4,$4,$5::date+time '10:00',$5::date+time '11:00',100,false,$5,now(),$5)",[id,users.client.id,body.branchId,users.courier.id,day]);
 await call('admin','get','/business-days');assert.equal((await pool.query('SELECT closed_at FROM business_days WHERE day=$1',[day])).rows[0].closed_at,null);
 const submitted=await call('courier','post','/settlements',{day,receivedCash:0});assert.equal(submitted.status,200,JSON.stringify(submitted.body));assert.equal((await pool.query('SELECT closed_at FROM business_days WHERE day=$1',[day])).rows[0].closed_at,null);
 const confirmed=await call('admin','post','/settlements',{day,courierId:users.courier.id,confirm:true});assert.equal(confirmed.status,200,JSON.stringify(confirmed.body));assert.ok((await pool.query('SELECT closed_at FROM business_days WHERE day=$1',[day])).rows[0].closed_at);
});
test("Cartera y cobros de mensajero se limitan a sus pedidos; fuera de zona no hay efectivo",async()=>{
 const courier=await call('admin','post','/users',{name:'Otro mensajero',email:'courier2@demo.test',role:'courier'});assert.equal(courier.status,200);await login('courier2');
 const branch=(await call('owner','get','/branches')).body[0];const created=await call('owner','post','/orders',{...body,branchId:branch.id,credit:false,paymentMethod:'online'},randomUUID());assert.equal(created.status,200);await call('admin','post','/orders/'+created.body.id+'/action',{action:'confirm'});await call('admin','post','/orders/'+created.body.id+'/action',{action:'assign',courierId:users.courier2.id});
 const hidden=(await call('courier','get','/credit-accounts')).body;assert.ok(!hidden.some(r=>r.id===users.owner.id));assert.equal((await call('courier','get','/credit-accounts/'+users.owner.id+'/orders')).body.length,0);
 const own=(await call('courier2','get','/credit-accounts')).body;assert.ok(own.some(r=>r.id===users.owner.id));const inv=(await call('courier2','get','/invoices')).body.find(i=>i.order_id===created.body.id);assert.ok(inv);
 const cash=await call('courier2','post','/payments',{clientId:users.owner.id,method:'cash',amount:1,allocations:[{invoiceId:inv.id,amount:1}]},randomUUID());assert.equal(cash.status,400);
 assert.equal((await call('courier2','get','/settlement-days')).status,200);
});
test("Socket exige sesión y solo transmite invalidaciones sin datos privados", async () => {
  const { createRealtime } = await import("../dist-server/realtime.js");
  const { io: connect } = await import("socket.io-client");
  const io = createRealtime(app);
  await nest.listen(0, "127.0.0.1");
  const address = app.address();
  const url = "http://127.0.0.1:" + address.port;
  const unauth = connect(url, { autoConnect: false, reconnection: false });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(Error("Socket sin respuesta")), 3000);
    unauth.on("connect_error", (e) => {
      clearTimeout(t);
      assert.equal(e.message, "Unauthorized");
      unauth.disconnect();
      resolve();
    });
    unauth.connect();
  });
  const client = connect(url, {
    autoConnect: false,
    reconnection: false,
    extraHeaders: { Cookie: users.client.cookie },
  });
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(
      () => reject(Error("Socket no recuperó estado")),
      3000,
    );
    client.on("refresh", (payload) => {
      clearTimeout(t);
      assert.equal(payload, undefined);
      resolve();
    });
    client.on("connect_error", reject);
    client.connect();
  });
  client.disconnect();
  await io.close();
});
after(async () => {
  await nest.close();
  await pool.end();
});
test('Lote demo es exclusivo de admin, no duplica ni crea facturas y no cuenta como venta',async()=>{
 const denied=await call('client','post','/demo-data',{email:'owner@demo.test'});assert.equal(denied.status,403);
 const beforeDemo=(await call('admin','get','/analytics?from=2000-01-01&to=2100-01-01')).body.totals;
 const made=await call('admin','post','/demo-data',{email:'owner@demo.test',courierId:users.courier.id});assert.equal(made.status,200,JSON.stringify(made.body));assert.equal(made.body.branch_ids.length,9);assert.equal(made.body.order_ids.length,9);assert.deepEqual((await call('admin','get','/analytics?from=2000-01-01&to=2100-01-01')).body.totals,beforeDemo);
 const repeat=await call('admin','post','/demo-data',{email:'owner@demo.test'});assert.equal(repeat.body.id,made.body.id);
 assert.equal((await pool.query('SELECT count(*)::int n FROM invoices WHERE order_id=ANY($1::uuid[])',[made.body.order_ids])).rows[0].n,0);
 const outside=(await pool.query("SELECT o.payment_method,b.city FROM orders o JOIN branches b ON b.id=o.branch_id WHERE o.demo_batch_id=$1 AND b.city='Bogotá'",[made.body.id])).rows[0];assert.equal(outside.payment_method,'online');
 assert.equal((await call('client','get','/orders/'+made.body.order_ids[0])).status,404);
});

test("Recorridos automáticos limitados al mensajero y jornada, con grupos de máximo cinco",async()=>{
 const batch=(await pool.query("SELECT * FROM demo_batches WHERE client_id=$1",[users.owner.id])).rows[0];
 await pool.query("UPDATE orders SET operation_day=(now() AT TIME ZONE 'America/Bogota')::date WHERE demo_batch_id=$1",[batch.id]);
 const routes=await call('courier','get','/delivery-routes');assert.equal(routes.status,200,JSON.stringify(routes.body));assert.equal(routes.body.groups.flatMap(g=>g.stops).length,9);assert.ok(routes.body.groups.every(g=>g.stops.length<=5));assert.ok(routes.body.groups.every(g=>g.stops.every(s=>s.city!=='Bogotá')||g.stops.every(s=>s.city==='Bogotá')));assert.ok(routes.body.groups.every(g=>['distance','carrier'].includes(g.mode)));
 const futureDay='2099-01-15';
 const futureOrder=batch.order_ids[0];
 await pool.query("UPDATE orders SET operation_day=$2 WHERE id=$1",[futureOrder,futureDay]);
 const futureRoutes=await call('courier','get','/delivery-routes?day='+futureDay);
 assert.equal(futureRoutes.status,200);assert.equal(futureRoutes.body.day,futureDay);assert.deepEqual(futureRoutes.body.groups.flatMap(g=>g.stops.map(s=>s.id)),[futureOrder]);
 assert.ok((await call('courier','get','/orders')).body.some(o=>o.id===futureOrder));
 assert.ok((await call('courier','get','/delivery-routes')).body.groups.every(g=>g.stops.every(s=>s.id!==futureOrder)));
 assert.equal((await call('courier','get','/delivery-routes?day=2026-02-30')).status,400);
 await pool.query("UPDATE orders SET operation_day=(now() AT TIME ZONE 'America/Bogota')::date WHERE id=$1",[futureOrder]);
 assert.equal((await call('client','get','/delivery-routes')).status,403);assert.equal((await call('courier2','get','/delivery-routes')).body.groups.length,0);
 const id=batch.branch_ids[0];assert.equal((await call('client','patch','/branches/'+id+'/location',{lat:7,lng:-73})).status,404);assert.equal((await call('owner','patch','/branches/'+id+'/location',{lat:91,lng:-73})).status,400);assert.equal((await call('owner','patch','/branches/'+id+'/location',{lat:7.01,lng:-73.04})).status,200);
});
test('Recorrido: inicio atómico, bloqueo de edición en camino y reagrupación de los pendientes',async()=>{
 const planned=await call('courier','get','/delivery-routes');const run=planned.body.groups.find(g=>g.mode!=='carrier'&&g.stops.length>1);assert.ok(run);const ids=run.stops.map(o=>o.id);assert.equal((await call('courier2','post','/delivery-routes/'+run.id+'/start',{})).status,404);
 await pool.query("UPDATE orders SET status='preparing' WHERE id=$1",[ids[0]]);assert.equal((await call('courier','post','/delivery-routes/'+run.id+'/start',{})).status,409);assert.equal((await pool.query("SELECT count(*)::int n FROM orders WHERE id=ANY($1::uuid[]) AND status='enroute'",[ids])).rows[0].n,0);
 await pool.query("UPDATE orders SET status='ready' WHERE id=$1",[ids[0]]);assert.equal((await call('courier','post','/delivery-routes/'+run.id+'/start',{})).status,200);assert.equal((await call('courier','post','/delivery-routes/'+run.id+'/start',{})).status,200);assert.equal((await pool.query("SELECT count(*)::int n FROM orders WHERE id=ANY($1::uuid[]) AND status='enroute'",[ids])).rows[0].n,ids.length);
 assert.equal((await call('courier','patch','/delivery-routes/'+run.id,{orderIds:[ids[0]]})).status,409);const after=(await call('courier','get','/delivery-routes')).body;assert.deepEqual(after.groups.find(g=>g.id===run.id).stops.map(o=>o.id),ids);assert.ok(after.groups.filter(g=>g.id!==run.id).every(g=>g.stops.every(o=>!ids.includes(o.id))));
 const draft=after.groups.find(g=>g.status==='draft'&&g.mode!=='carrier');assert.ok(draft);assert.equal((await call('courier','patch','/delivery-routes/'+draft.id,{orderIds:[draft.stops[0].id]})).status,200);const edited=(await call('courier','get','/delivery-routes')).body.groups.find(g=>g.id===draft.id);assert.equal(edited.stops.length,1);assert.equal(edited.manual,true);assert.equal((await call('courier','post','/delivery-routes/'+draft.id+'/start',{})).status,200);assert.deepEqual((await call('courier','get','/delivery-routes')).body.groups.find(g=>g.id===draft.id).stops.map(o=>o.id),[draft.stops[0].id]);
});
test('Disponibles requieren solicitud y aprobación; dos mensajeros no pueden obtener el mismo pedido',async()=>{
 const batch=(await pool.query('SELECT * FROM demo_batches WHERE client_id=$1',[users.owner.id])).rows[0];const row=(await pool.query("SELECT o.id FROM orders o JOIN branches b ON b.id=o.branch_id WHERE o.id=ANY($1::uuid[]) AND o.status='ready' AND b.city<>'Bogotá' LIMIT 1",[batch.order_ids])).rows[0];assert.ok(row);await pool.query('UPDATE orders SET courier_id=NULL WHERE id=$1',[row.id]);
 const first=await call('courier','post','/delivery-route-requests',{orderIds:[row.id]});assert.equal(first.status,200,JSON.stringify(first.body));const second=await call('courier2','post','/delivery-route-requests',{orderIds:[row.id]});assert.equal(second.status,200);assert.equal((await pool.query('SELECT courier_id FROM orders WHERE id=$1',[row.id])).rows[0].courier_id,null);
 assert.equal((await call('courier','post','/delivery-routes/'+first.body.id+'/decision',{approve:true})).status,403);const approvals=await Promise.all([call('admin','post','/delivery-routes/'+first.body.id+'/decision',{approve:true}),call('admin','post','/delivery-routes/'+second.body.id+'/decision',{approve:true})]);assert.deepEqual(approvals.map(r=>r.status).sort(),[200,409]);
});
test('Comprobante obligatorio al cobrar, privado y persistido con el abono',async()=>{
 const before=(await pool.query('SELECT count(*)::int n FROM payments')).rows[0].n;const denied=await request(app).post('/api/payments').set('Origin',origin).set('Cookie',users.courier.cookie).set('Idempotency-Key',randomUUID()).send({clientId:users.client.id,method:'cash',amount:100});assert.equal(denied.status,400);assert.equal((await pool.query('SELECT count(*)::int n FROM payments')).rows[0].n,before);
 const proof=(await pool.query('SELECT payment_id FROM payment_proofs LIMIT 1')).rows[0];assert.ok(proof);assert.equal((await call('admin','get','/payments/'+proof.payment_id+'/proof')).status,200);assert.equal((await call('owner','get','/payments/'+proof.payment_id+'/proof')).status,404);
});
test('Unidades libres por presentación y cantidades enteras para caja; historial intacto',async()=>{
 const group=await call('admin','post','/product-groups',{name:'Panela por unidad',presentations:[{label:'Bloque',units:[{unit:'Unidad',price:200000},{unit:'Caja x 24',price:4500000}]}]});assert.equal(group.status,200,JSON.stringify(group.body));const variants=(await call('admin','get','/product-groups/'+group.body.id)).body.variants;assert.equal(variants.length,2);const box=variants.find(v=>v.unit==='Caja x 24');assert.equal((await call('client','post','/orders',{...body,credit:false,items:[{productId:box.id,quantity:.5}]},randomUUID())).status,400);assert.equal((await call('client','post','/orders',{...body,credit:false,items:[{productId:box.id,quantity:1}]},randomUUID())).status,200);
});
test('Editar sucursal conserva la dirección de pedidos existentes y respeta propietario',async()=>{
 const before=(await call('client','get','/orders/'+order.id)).body;assert.equal((await call('owner','patch','/branches/'+body.branchId,{address:'No autorizada',city:'Bogotá',lat:4.6,lng:-74.1})).status,404);
 assert.equal((await call('client','patch','/branches/'+body.branchId,{address:'Nueva sucursal editada',city:'Bogotá',lat:4.6,lng:-74.1})).status,200);assert.equal((await call('client','get','/branches')).body.find(b=>b.id===body.branchId).address,'Nueva sucursal editada');assert.equal((await call('client','get','/orders/'+order.id)).body.address,before.address);const plant=(await call('preparation','get','/orders')).body;assert.ok(plant.every(o=>typeof o.client_name==='string'&&!('courier_id' in o)&&!('total' in o)));
});
test('Fin de frecuencia posterior al día base y estados de avisos en español',async()=>{
 const same=String(body.start).slice(0,10);const denied=await call('client','post','/orders',{...body,credit:false,recurrence:{enabled:true,frequency:'days',intervalDays:1,weekdays:[],endDay:same}},randomUUID());assert.equal(denied.status,400);const notices=(await call('client','get','/notifications')).body;assert.ok(notices.every(n=>!/^Pedido: (pending|confirmed|preparing|ready|enroute|delivered)$/.test(n.title)));
});
test('Unidades: renombrar, quitar y permitir decimales conserva el pedido histórico',async()=>{
 const g=await call('admin','post','/product-groups',{name:'Unidades editables',presentations:[{label:'Líquida',units:[{unit:'Litro',fractional:true,price:10000},{unit:'Botella',fractional:false,price:15000}]}]});assert.equal(g.status,200);const variants=(await call('admin','get','/product-groups/'+g.body.id)).body.variants,liter=variants.find(v=>v.unit==='Litro'),bottle=variants.find(v=>v.unit==='Botella');assert.equal(liter.allows_fraction,true);const created=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online',items:[{productId:liter.id,quantity:1.5}]},randomUUID());assert.equal(created.status,200,JSON.stringify(created.body));
 const updated=await call('admin','put','/product-groups/'+g.body.id,{name:'Unidades editables',presentations:[{label:'Líquida',units:[{id:liter.id,unit:'Litro de 1000 ml',fractional:true,price:12000}]}]});assert.equal(updated.status,200);assert.equal((await call('client','post','/orders',{...body,credit:false,paymentMethod:'online',items:[{productId:bottle.id,quantity:1}]},randomUUID())).status,400);const old=(await call('client','get','/orders/'+created.body.id)).body.items[0];assert.ok(old.name.endsWith('(Litro)'));assert.equal(Number(old.price),10000);assert.equal(Number(old.quantity),1.5);const duplicate=await call('admin','post','/product-groups',{name:'Duplicadas',presentations:[{label:'Bloque',units:[{unit:'Caja',price:100},{unit:'caja',price:100}]}]});assert.equal(duplicate.status,400);
});
test('Eliminar y restaurar sucursales conserva pedidos, pausa frecuencias y restringe propietario', async()=>{
 const made=await call('client','post','/branches',{address:'Sucursal a eliminar',city:'Bucaramanga'});assert.equal(made.status,200);const id=made.body.id;
 const placed=await call('client','post','/orders',{...body,branchId:id,credit:false,recurrence:{enabled:true,frequency:'days',intervalDays:2,weekdays:[]}},randomUUID());assert.equal(placed.status,200,JSON.stringify(placed.body));
 const schedule=(await pool.query("SELECT id FROM order_schedules WHERE source_order_id=$1",[placed.body.id])).rows[0];assert.ok(schedule);
 assert.equal((await call('owner','delete','/branches/'+id)).status,404);
 assert.equal((await call('client','delete','/branches/'+id)).status,200);
 assert.ok(!(await call('client','get','/branches')).body.some(b=>b.id===id));
 assert.ok((await call('client','get','/branches?includeDeleted=true')).body.some(b=>b.id===id&&b.deleted_at));
 assert.equal((await call('client','get','/orders/'+placed.body.id)).body.address,'Sucursal a eliminar');
 assert.equal((await pool.query('SELECT active FROM order_schedules WHERE id=$1',[schedule.id])).rows[0].active,false);
 assert.equal((await call('client','patch','/schedules/'+schedule.id,{active:true})).status,409);
 assert.equal((await call('client','post','/orders',{...body,branchId:id,credit:false},randomUUID())).status,400);
 assert.equal((await call('owner','post','/branches/'+id+'/restore',{})).status,404);
 assert.equal((await call('admin','post','/branches/'+id+'/restore',{})).status,200);
 assert.ok((await call('client','get','/branches')).body.some(b=>b.id===id));
 assert.equal((await pool.query('SELECT active FROM order_schedules WHERE id=$1',[schedule.id])).rows[0].active,false);
});
test('Rol personalizado con Pedidos acepta y rechaza; sin módulo no puede hacerlo', async()=>{
 const make=async()=>{const r=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online'},randomUUID());assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const accepted=await make();assert.equal((await call('courier','post','/orders/'+accepted.id+'/action',{action:'confirm'})).status,403);
 assert.equal((await call('custom','post','/orders/'+accepted.id+'/action',{action:'confirm'})).status,200);
 const rejected=await make();assert.equal((await call('custom','post','/orders/'+rejected.id+'/action',{action:'reject',reason:'No hay disponibilidad'})).status,200);
 const denied=await make();await call('admin','patch','/users/'+users.custom.id,{permissions:['plant']});await login('custom');
 assert.equal((await call('custom','post','/orders/'+denied.id+'/action',{action:'confirm'})).status,403);
 assert.equal((await call('custom','post','/orders/'+denied.id+'/action',{action:'reject',reason:'Sin permiso'})).status,403);
 assert.equal((await pool.query('SELECT status FROM orders WHERE id=$1',[denied.id])).rows[0].status,'pending');
 await call('admin','patch','/users/'+users.custom.id,{permissions:['orders','plant']});await login('custom');
});
test('Cliente y administración deben sumar las horas de anticipación al inicio',async()=>{
 const previous=(await call('admin','get','/settings')).body, oldNow=Date.now;
 const day=new Date();day.setUTCDate(day.getUTCDate()+20);const key=day.toISOString().slice(0,10);
 try {
  const week=Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,{enabled:true,open:'06:00',close:'18:00',leadHours:2}]));
  assert.equal((await call('admin','put','/settings',{...previous,weeklySchedule:week})).status,200);
  Date.now=()=>+new Date(key+'T08:00:00-05:00');
  const early={...body,clientId:users.client.id,start:key+'T09:00:00-05:00',end:key+'T16:00:00-05:00',credit:false,paymentMethod:'online'};
  for(const role of ['client','admin']) { assert.equal((await call(role,'post','/orders',early,randomUUID())).status,400);assert.equal((await call(role,'post','/orders',{...early,start:key+'T10:05:00-05:00'},randomUUID())).status,200); }
 } finally {Date.now=oldNow;await call('admin','put','/settings',previous);}
});
test('Pedidos y saldo: paginación del servidor conserva alcance y no repite filas',async()=>{
 const all=(await call('admin','get','/credit-accounts/'+users.client.id+'/orders')).body;assert.ok(all.length>2);
 const first=await call('admin','get','/credit-accounts/'+users.client.id+'/orders?page=0&pageSize=2');const second=await call('admin','get','/credit-accounts/'+users.client.id+'/orders?page=1&pageSize=2');assert.equal(first.status,200);assert.equal(first.body.total,all.length);assert.equal(first.body.rows.length,2);assert.ok(!first.body.rows.some(a=>second.body.rows.some(b=>a.id===b.id)));
 assert.equal((await call('owner','get','/credit-accounts/'+users.client.id+'/orders?page=0')).status,404);
 assert.equal((await call('admin','get','/credit-accounts/'+users.client.id+'/orders?page=-1')).status,400);
 const courier=(await call('courier','get','/credit-accounts/'+users.client.id+'/orders?page=0&pageSize=100')).body;assert.equal(courier.total,(await call('courier','get','/credit-accounts/'+users.client.id+'/orders')).body.length);
});
test('Entrega fallida permite administración y mensajero asignado, pero protege estado y propiedad',async()=>{
 const o=(await pool.query("SELECT id,courier_id FROM orders WHERE status='enroute' AND courier_id=$1 LIMIT 1",[users.courier.id])).rows[0];assert.ok(o);
 assert.equal((await call('admin','post','/orders/'+o.id+'/action',{action:'failed',reason:'No abrieron la puerta'})).status,200);
 assert.equal((await call('courier','post','/orders/'+o.id+'/action',{action:'failed',reason:'Cliente no responde'})).status,409);
 assert.equal((await call('courier2','post','/orders/'+o.id+'/action',{action:'failed',reason:'No autorizado'})).status,404);
 const saved=(await pool.query('SELECT reason,status FROM orders WHERE id=$1',[o.id])).rows[0];assert.equal(saved.reason,'No abrieron la puerta');assert.equal(saved.status,'rejected');
 const ready=(await pool.query("SELECT id FROM orders WHERE status='ready' LIMIT 1")).rows[0];assert.equal((await call('admin','post','/orders/'+ready.id+'/action',{action:'failed',reason:'Aún no sale'})).status,409);
});
test('Asignación parcial retira pedidos de solicitudes y aprobar conserva únicamente disponibles',async()=>{
 const branch=(await call('owner','get','/branches')).body[0], list=[];
 for(let i=0;i<2;i++){const r=await call('owner','post','/orders',{...body,branchId:branch.id,credit:false,paymentMethod:'online'},randomUUID());assert.equal(r.status,200);list.push(r.body.id);await call('admin','post','/orders/'+r.body.id+'/action',{action:'confirm'});}
 const day=(await call('admin','get','/business-day')).body.day;await pool.query("UPDATE orders SET operation_day=$2 WHERE id=ANY($1::uuid[])",[list,day]);
 const requested=await call('courier','post','/delivery-route-requests',{orderIds:list});assert.equal(requested.status,200,JSON.stringify(requested.body));
 assert.equal((await call('admin','post','/orders/'+list[0]+'/action',{action:'assign',courierId:users.courier2.id})).status,200);
 const remaining=(await call('admin','get','/delivery-route-requests')).body.find(r=>r.id===requested.body.id);assert.deepEqual(remaining.order_ids,[list[1]]);assert.equal(remaining.stops.length,1);
 assert.equal((await call('admin','post','/delivery-routes/'+requested.body.id+'/decision',{approve:true})).status,200);
 assert.equal((await pool.query('SELECT courier_id FROM orders WHERE id=$1',[list[0]])).rows[0].courier_id,users.courier2.id);
 assert.equal((await pool.query('SELECT courier_id FROM orders WHERE id=$1',[list[1]])).rows[0].courier_id,users.courier.id);
 assert.ok(!(await call('admin','get','/delivery-route-requests')).body.some(r=>r.id===requested.body.id));
});
test('Entrega fallida pasa a rechazado; reprogramar recupera En camino, mensajero, factura y crédito',async()=>{
 await pool.query('UPDATE users SET credit_limit=credit_used+100000000 WHERE id=$1',[users.client.id]);
 const r=await call('client','post','/orders',{...body,credit:true},randomUUID());assert.equal(r.status,200,JSON.stringify(r.body));const id=r.body.id;
 for(const action of ['confirm','prepare','ready'])assert.equal((await call('admin','post','/orders/'+id+'/action',{action})).status,200);
 await call('admin','post','/orders/'+id+'/action',{action:'assign',courierId:users.courier.id});await call('admin','post','/orders/'+id+'/action',{action:'depart'});
 const invoice=(await pool.query('SELECT * FROM invoices WHERE order_id=$1',[id])).rows[0],credit=(await pool.query('SELECT credit_used FROM users WHERE id=$1',[users.client.id])).rows[0].credit_used;
 assert.equal((await call('courier','post','/orders/'+id+'/action',{action:'failed',reason:'Local cerrado'})).status,200);
 const failed=(await pool.query('SELECT * FROM orders WHERE id=$1',[id])).rows[0];assert.equal(failed.status,'rejected');assert.ok(failed.delivery_failed_at);assert.equal(failed.courier_id,users.courier.id);
 const start=new Date(body.start);start.setUTCDate(start.getUTCDate()+1);const end=new Date(+start+3600000);
 const scheduled=await call('admin','post','/orders/'+id+'/action',{action:'reschedule',start:start.toISOString(),end:end.toISOString()});assert.equal(scheduled.status,200,JSON.stringify(scheduled.body));
 const resumed=(await pool.query('SELECT * FROM orders WHERE id=$1',[id])).rows[0];assert.equal(resumed.status,'enroute');assert.equal(resumed.courier_id,users.courier.id);assert.equal(resumed.delivery_failed_at,null);
 assert.equal((await pool.query('SELECT id FROM invoices WHERE order_id=$1',[id])).rows[0].id,invoice.id);assert.equal((await pool.query('SELECT credit_used FROM users WHERE id=$1',[users.client.id])).rows[0].credit_used,credit);
 assert.ok((await pool.query("SELECT 1 FROM delivery_runs WHERE courier_id=$1 AND status='enroute' AND $2=ANY(order_ids)",[users.courier.id,id])).rowCount);
 const notes=(await pool.query("SELECT details FROM audit WHERE order_id=$1 AND action='failed'",[id])).rows;assert.ok(notes.some(a=>a.details.reason==='Local cerrado'));
});
test('Limpieza administrativa reversible conserva catálogo, usuarios y archivos binarios',async()=>{
 const {cleanupOperations,restoreOperations,maintenancePreview,operationalTables}=await import('../dist-server/maintenance.js');
 assert.equal((await call('client','get','/maintenance/preview')).status,403);
 assert.equal((await call('courier','post','/maintenance/cleanup',{confirmation:'LIMPIAR DELIPIÑA'})).status,403);
 assert.equal((await call('admin','post','/maintenance/cleanup',{confirmation:'incorrecto'})).status,400);
 const invoice=(await pool.query('SELECT id FROM invoices LIMIT 1')).rows[0];
 const bytes=Buffer.from([0,1,127,128,255]);
 await pool.query("INSERT INTO invoice_photos(invoice_id,mime,data) VALUES($1,'image/png',$2) ON CONFLICT(invoice_id) DO UPDATE SET data=$2",[invoice.id,bytes]);
 const before=await maintenancePreview();
 const credits=(await pool.query('SELECT id,credit_used FROM users ORDER BY id')).rows;
 const cleared=await cleanupOperations(users.admin.id,'LIMPIAR DELIPIÑA');
 for(const name of operationalTables)assert.equal(Number((await pool.query('SELECT count(*) FROM '+name)).rows[0].count),0,name);
 assert.equal((await pool.query('SELECT count(*) FROM users WHERE credit_used<>0')).rows[0].count,'0');
 assert.deepEqual((await maintenancePreview()).preserved,before.preserved);
 assert.equal((await call('client','get','/maintenance/archives/'+cleared.id+'/download')).status,403);
 await pool.query("INSERT INTO business_days(day,cutoff_at) VALUES((now() AT TIME ZONE 'America/Bogota')::date,now())");
 const current=await call('admin','get','/business-day');assert.equal(current.status,200);assert.ok(current.body.day);assert.ok(current.body.cutoffAt);
 await call('admin','get','/business-days');await call('admin','get','/business-day');
 assert.equal((await pool.query('SELECT count(*) FROM business_days')).rows[0].count,'0','Consultar apertura o días futuros no crea jornadas sin pedidos');
 const restored=await restoreOperations(users.admin.id,cleared.id,'RESTAURAR DELIPIÑA');
 const after=await maintenancePreview();assert.deepEqual(after.counts,before.counts);assert.deepEqual(after.preserved,before.preserved);
 assert.deepEqual((await pool.query('SELECT id,credit_used FROM users ORDER BY id')).rows,credits);
 assert.deepEqual((await pool.query('SELECT data FROM invoice_photos WHERE invoice_id=$1',[invoice.id])).rows[0].data,bytes);
 assert.ok((await pool.query('SELECT 1 FROM maintenance_archives WHERE id=ANY($1::uuid[])',[[cleared.id,restored.safetyId]])).rowCount===2);
});
test('FCM vincula un dispositivo con código de un solo uso, permiso y aislamiento de usuario',async()=>{
 const previous=process.env.FIREBASE_SERVICE_ACCOUNT;process.env.FIREBASE_SERVICE_ACCOUNT='{}';
 try{
 const deviceKey='a'.repeat(64),token='test-device-token-'.repeat(8);
 const pair=await request(app).post('/api/native-push/pair').send({deviceKey,token});assert.equal(pair.status,200,JSON.stringify(pair.body));assert.equal(pair.body.code.length,64);
 assert.equal((await request(app).post('/api/native-push/claim').set('Origin',origin).send({code:pair.body.code})).status,401);
 const claimed=await call('client','post','/native-push/claim',{code:pair.body.code});assert.equal(claimed.status,200);
 assert.equal((await call('admin','post','/native-push/claim',{code:pair.body.code})).status,409);
 assert.equal((await call('admin','get','/native-push/device?id='+claimed.body.id)).body.id,null);
 assert.equal((await call('admin','put','/native-push/device',{id:claimed.body.id,enabled:false})).status,404);
 const own=(await call('client','get','/native-push/device?id='+claimed.body.id)).body;assert.equal(own.enabled,true);assert.equal(own.token,undefined);
 assert.equal((await call('client','put','/native-push/device',{id:claimed.body.id,enabled:false})).status,200);
 assert.equal((await call('client','get','/native-push/device?id='+claimed.body.id)).body.enabled,false);
 const expired=await request(app).post('/api/native-push/pair').send({deviceKey,token});await pool.query("UPDATE native_push_devices SET expires_at=now()-interval '1 minute' WHERE id=$1",[claimed.body.id]);assert.equal((await call('client','post','/native-push/claim',{code:expired.body.code})).status,409);
 await pool.query('DELETE FROM native_push_devices WHERE id=$1',[claimed.body.id]);
 }finally{if(previous===undefined)delete process.env.FIREBASE_SERVICE_ACCOUNT;else process.env.FIREBASE_SERVICE_ACCOUNT=previous;}
});

test('FCM nativo exige sesión y mueve el dispositivo al usuario que inicia sesión',async()=>{
 const previous=process.env.FIREBASE_SERVICE_ACCOUNT;process.env.FIREBASE_SERVICE_ACCOUNT='{}';
 let id:string|undefined;
 try {
 const deviceKey='b'.repeat(64),token='native-device-token-'.repeat(8);
 assert.equal((await request(app).post('/api/native-push/register').set('Origin',origin).send({deviceKey,token})).status,401);
 assert.equal((await call('client','post','/native-push/register',{deviceKey,token:'short'})).status,400);
 const created=await call('client','post','/native-push/register',{deviceKey,token});assert.equal(created.status,200);id=created.body.id;
 const rotated=await call('client','post','/native-push/register',{deviceKey,token:token+'rotated'});assert.equal(rotated.body.id,id);
 assert.equal((await call('admin','put','/native-push/device',{id,enabled:false})).status,404);
 assert.equal((await call('client','post','/native-push/register',{deviceKey,token,platform:'invalid'})).status,400);
 const iosReady=process.env.FIREBASE_IOS_PUSH_READY; delete process.env.FIREBASE_IOS_PUSH_READY;
 assert.equal((await call('client','post','/native-push/register',{deviceKey,token,platform:'ios'})).status,503);
 process.env.FIREBASE_IOS_PUSH_READY='true';
 const moved=await call('admin','post','/native-push/register',{deviceKey,token,platform:'ios'});
 assert.equal((await pool.query('SELECT platform FROM native_push_devices WHERE id=$1',[id])).rows[0].platform,'ios');
 if(iosReady===undefined)delete process.env.FIREBASE_IOS_PUSH_READY;else process.env.FIREBASE_IOS_PUSH_READY=iosReady;assert.equal(moved.body.id,id);
 assert.equal((await call('client','get','/native-push/device?id='+id)).body.id,null);
 assert.equal((await call('admin','get','/native-push/device?id='+id)).body.enabled,true);
 assert.equal((await call('admin','put','/native-push/device',{id,enabled:false})).status,200);
 }finally{if(id)await pool.query('DELETE FROM native_push_devices WHERE id=$1',[id]);if(previous===undefined)delete process.env.FIREBASE_SERVICE_ACCOUNT;else process.env.FIREBASE_SERVICE_ACCOUNT=previous;}
});

test('Google Maps conserva metadatos de origen y sucursal; las coordenadas vencidas se retiran', async()=>{
 const {maintainGoogleLocations}=await import('../dist-server/google-locations.js');
 const created=await call('admin','post','/branches',{clientId:users.client.id,address:'Sucursal de prueba Google',city:'Girón',lat:7.07,lng:-73.16,locationSource:'google',placeId:'google-test-place'});
 assert.equal(created.status,200,JSON.stringify(created.body));const branch=created.body;
 try{
 assert.equal(branch.location_source,'google');assert.equal(branch.location_place_id,'google-test-place');
 assert.ok(+new Date(branch.location_expires_at)>Date.now());assert.ok(+new Date(branch.location_expires_at)<Date.now()+30*86400000);
 const edited=await call('admin','patch','/branches/'+branch.id,{address:branch.address,city:branch.city,lat:branch.lat,lng:branch.lng,locationSource:'google',placeId:branch.location_place_id,expiresAt:branch.location_expires_at});assert.equal(edited.status,200);assert.equal(+new Date(edited.body.location_expires_at),+new Date(branch.location_expires_at));
 await pool.query("UPDATE branches SET location_expires_at=now()-interval '1 hour' WHERE id=$1",[branch.id]);
 await maintainGoogleLocations(true);
 const stale=(await pool.query('SELECT * FROM branches WHERE id=$1',[branch.id])).rows[0];assert.equal(stale.lat,null);assert.equal(stale.lng,null);assert.equal(stale.location_place_id,'google-test-place');
 assert.equal((await request(app).get('/api/maps/config')).status,401);
 const config=await call('admin','get','/maps/config');assert.equal(config.status,200);assert.equal(config.body.serverKey,undefined);
 }finally{await pool.query('DELETE FROM branches WHERE id=$1',[branch.id]);}
});

test('Acciones rápidas de avisos verifican permiso, propietario y revisión; lectura es atómica',async()=>{
 const make=async()=>{const r=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online'},randomUUID());assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const order=await make();
 const notice=async(role,id)=>(await call(role,'get','/notifications')).body.find(n=>n.order_id===id&&n.status==='pending');
 const n=await notice('admin',order.id), custom=await notice('custom',order.id), own=await notice('client',order.id);
 const decision=(n,action='confirm')=>({action,notificationId:n.id,revision:n.revision});
 assert.equal((await call('client','post','/orders/'+order.id+'/action',decision(own))).status,403);
 assert.equal((await call('courier','post','/orders/'+order.id+'/action',decision(n))).status,403);
 assert.equal((await call('admin','post','/orders/'+order.id+'/action',decision(custom))).status,404);
 assert.equal((await call('admin','post','/orders/'+order.id+'/action',{...decision(n),revision:n.revision+1})).status,409);
 assert.equal((await notice('admin',order.id)).read,false);
 assert.equal((await call('custom','post','/orders/'+order.id+'/action',decision(custom))).status,200);
 const customRows=(await call('custom','get','/notifications')).body.filter(n=>n.order_id===order.id);assert.equal(customRows.length,1);assert.equal(customRows[0].id,custom.id);assert.equal(customRows[0].title,"Pedido: Confirmado");assert.ok(customRows.every(n=>n.read));
 assert.equal((await call('admin','get','/notifications')).body.find(r=>r.id===n.id).read,false);
 assert.equal((await call('admin','post','/orders/'+order.id+'/action',decision(n,'reject'))).status,409);
 assert.equal((await pool.query('SELECT status FROM orders WHERE id=$1',[order.id])).rows[0].status,'confirmed');
 const reject=await make(), rejection=await notice('admin',reject.id);
 assert.equal((await call('admin','post','/orders/'+reject.id+'/action',decision(rejection,'reject'))).status,200);
 assert.ok((await call('admin','get','/notifications')).body.filter(n=>n.order_id===reject.id).every(n=>n.read));
 assert.equal((await pool.query('SELECT status FROM orders WHERE id=$1',[reject.id])).rows[0].status,'rejected');
});

test('Descartar persiste lectura, respeta revisión y permite reaparecer solo ante un cambio nuevo',async()=>{
 const created=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online'},randomUUID());assert.equal(created.status,200);
 const get=async(role)=>(await call(role,'get','/notifications')).body.find(n=>n.order_id===created.body.id);
 const n=await get('admin'), client=await get('client');
 assert.equal((await call('client','post','/notifications/'+n.id+'/dismiss',{revision:n.revision})).status,404);
 assert.equal((await call('admin','post','/notifications/'+n.id+'/dismiss',{revision:n.revision+1})).status,409);
 assert.equal((await get('admin')).read,false);
 assert.equal((await call('client','post','/notifications/'+client.id+'/dismiss',{revision:client.revision})).status,200);
 assert.equal(await get('client'),undefined);
 const before=(await call('admin','get','/notifications/counts')).body.find(r=>r.module==='orders')?.count||0;
 const dismissed=await call('admin','post','/notifications/'+n.id+'/dismiss',{revision:n.revision});assert.equal(dismissed.status,200);assert.equal(dismissed.body.read,true);assert.equal(dismissed.body.dismissed,true);
 assert.equal(await get('admin'),undefined);
 assert.equal((await call('admin','get','/notifications/counts')).body.find(r=>r.module==='orders')?.count||0,before-1);
 assert.equal((await call('admin','post','/notifications/'+n.id+'/dismiss',{revision:n.revision})).status,200);
 assert.equal((await call('admin','post','/orders/'+created.body.id+'/action',{action:'confirm'})).status,200);
 const updated=await get('admin');assert.equal(updated.id,n.id);assert.equal(updated.dismissed,false);assert.equal(updated.read,false);assert.equal(updated.status,'confirmed');assert.equal(updated.title,'Pedido: Confirmado');
 assert.equal((await call('admin','post','/notifications/'+n.id+'/dismiss',{revision:n.revision})).status,409);assert.ok(await get('admin'));
});

test('La reparación conserva IDs históricos pero muestra solo el estado actual por pedido',async()=>{
 const {readFile}=await import('node:fs/promises');const c=await pool.connect();
 try{
 await c.query('BEGIN');
 await c.query('CREATE TEMP TABLE orders(id uuid PRIMARY KEY,status text) ON COMMIT DROP');
 await c.query('CREATE TEMP TABLE notifications(id uuid PRIMARY KEY,user_id uuid,order_id uuid,status text,title text,read boolean,event_key text,revision int,updated_at timestamptz,UNIQUE(user_id,event_key)) ON COMMIT DROP');
 const user=randomUUID(),order=randomUUID(),ready=randomUUID(),pending=randomUUID();
 await c.query("INSERT INTO orders VALUES($1,'ready')",[order]);
 await c.query("INSERT INTO notifications VALUES($1,$3,$4,'ready','Pedido: Listo para despacho',false,'order:ready',2,now()-interval '1 hour'),($2,$3,$4,'pending','Nuevo pedido',false,'order:pending',1,now())",[ready,pending,user,order]);
 await c.query(await readFile('migrations/024.sql','utf8'));
 const rows=(await c.query('SELECT * FROM notifications')).rows;assert.equal(rows.length,2);
 const visible=rows.filter(n=>!n.dismissed);assert.equal(visible.length,1);assert.equal(visible[0].id,ready);assert.equal(visible[0].status,'ready');assert.equal(visible[0].event_key,'order:'+order);
 assert.equal(rows.find(n=>n.id===pending).dismissed,true);assert.equal(rows.find(n=>n.id===pending).read,true);
 }finally{await c.query('ROLLBACK');c.release();}
});

test('Un pedido creado por administración espera aceptación explícita y reintentar no lo duplica',async()=>{
 const key=randomUUID(),payload={...body,clientId:users.client.id,credit:false,paymentMethod:'online'};
 const created=await call('admin','post','/orders',payload,key);assert.equal(created.status,200,JSON.stringify(created.body));assert.equal(created.body.status,'pending');
 const repeat=await call('admin','post','/orders',payload,key);assert.equal(repeat.status,200);assert.equal(repeat.body.id,created.body.id);
 const rows=(await call('admin','get','/notifications')).body.filter(n=>n.order_id===created.body.id);assert.equal(rows.length,1);assert.equal(rows[0].status,'pending');assert.equal(rows[0].title,'Nuevo pedido');
 assert.equal((await pool.query('SELECT count(*)::int n FROM invoices WHERE order_id=$1',[created.body.id])).rows[0].n,0);
 const audit=(await pool.query("SELECT * FROM audit WHERE order_id=$1 AND action='created'",[created.body.id])).rows;assert.equal(audit.length,1);assert.equal(audit[0].next_status,'pending');assert.equal(audit[0].details.source,'manual');
 const accepted=await call('admin','post','/orders/'+created.body.id+'/action',{action:'confirm',notificationId:rows[0].id,revision:rows[0].revision});assert.equal(accepted.status,200);
 assert.equal((await pool.query('SELECT status FROM orders WHERE id=$1',[created.body.id])).rows[0].status,'confirmed');
 assert.equal((await pool.query('SELECT count(*)::int n FROM invoices WHERE order_id=$1',[created.body.id])).rows[0].n,1);
 const notices=(await call('admin','get','/notifications')).body.filter(n=>n.order_id===created.body.id);assert.equal(notices.length,1);assert.equal(notices[0].id,rows[0].id);assert.equal(notices[0].status,'confirmed');
});

test('Los avisos aplazados no aparecen ni cuentan hasta el momento de activación',async()=>{
 const created=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online'},randomUUID());assert.equal(created.status,200);
 const notice=(await call('admin','get','/notifications')).body.find(n=>n.order_id===created.body.id);assert.ok(notice);
 const count=async()=>((await call('admin','get','/notifications/counts')).body.find(n=>n.module==='orders')?.count||0);
 const before=await count();
 await pool.query("UPDATE notifications SET available_at=now()+interval '1 hour' WHERE id=$1",[notice.id]);
 assert.ok(!(await call('admin','get','/notifications')).body.some(n=>n.id===notice.id));assert.equal(await count(),before-1);
 await pool.query("UPDATE notifications SET available_at=now()-interval '1 second',updated_at=now()-interval '3 days' WHERE id=$1",[notice.id]);
 const active=(await call('admin','get','/notifications')).body.find(n=>n.id===notice.id);assert.ok(active);assert.equal(active.read,false);assert.equal(await count(),before);
});

test('Hasta permite cierre más anticipación para cliente y admin, incluso al día siguiente',async()=>{
 const previous=(await call('admin','get','/settings')).body,oldNow=Date.now;
 const day=new Date();day.setUTCDate(day.getUTCDate()+25);const key=day.toISOString().slice(0,10);
 try{
 const week=Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,{enabled:true,open:'06:00',close:'18:00',leadHours:2}]));
 await pool.query('UPDATE settings SET data=data||$1::jsonb WHERE id=1',[JSON.stringify({weeklySchedule:week})]);Date.now=()=>+new Date(key+'T08:00:00-05:00');
 const payload={...body,clientId:users.client.id,credit:false,paymentMethod:'online',start:key+'T10:05:00-05:00',end:key+'T20:00:00-05:00'};
 for(const role of ['admin','client']){assert.equal((await call(role,'post','/orders',payload,randomUUID())).status,200);assert.equal((await call(role,'post','/orders',{...payload,end:key+'T20:01:00-05:00'},randomUUID())).status,400);}
 const night=Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,{enabled:true,open:'06:00',close:'23:00',leadHours:2}]));await pool.query('UPDATE settings SET data=data||$1::jsonb WHERE id=1',[JSON.stringify({weeklySchedule:night})]);
 const next=new Date(+new Date(key+'T12:00:00Z')+86400000).toISOString().slice(0,10);
 const result=await call('client','post','/orders',{...payload,end:next+'T01:00:00-05:00',recurrence:{enabled:true,frequency:'days',intervalDays:1,weekdays:[]}},randomUUID());assert.equal(result.status,200,JSON.stringify(result.body));
 assert.equal((await pool.query('SELECT body FROM order_schedules WHERE source_order_id=$1',[result.body.id])).rows[0].body.endDayOffset,1);
 }finally{Date.now=oldNow;await pool.query('UPDATE settings SET data=$1 WHERE id=1',[previous]);}
});

test('Catálogo personalizado administra productos, fotos y precios sin recibir permisos de usuarios o pedidos',async()=>{
 try{
 assert.equal((await call('admin','patch','/users/'+users.custom.id,{permissions:['catalog']})).status,200);await login('custom');
 assert.equal((await call('custom','get','/orders')).status,403);assert.equal((await call('custom','get','/analytics')).status,403);
 const clients=(await call('custom','get','/users')).body;assert.ok(clients.length);assert.ok(clients.every(u=>u.role==='client'&&u.active&&!('credit_limit' in u)&&!('email' in u)));
 assert.equal((await call('custom','post','/users',{name:'No permitido',email:'catalog-no@demo.test',role:'client'})).status,403);
 const created=await call('custom','post','/product-groups',{name:'Catálogo delegado',presentations:[{label:'Bloque',units:[{unit:'Unidad',price:9000}]}]});assert.equal(created.status,200,JSON.stringify(created.body));
 const group=(await call('custom','get','/product-groups/'+created.body.id)).body;const product=group.variants[0];assert.ok(product);
 assert.equal((await call('custom','post','/products/'+product.id+'/photo',{data:testProof})).status,200);
 assert.equal((await call('custom','put','/prices',{clientId:users.client.id,prices:[{productId:product.id,price:8000}]})).status,200);
 const priced=(await call('custom','get','/products?clientId='+users.client.id)).body.find(p=>p.id===product.id);assert.equal(Number(priced.price),8000);
 assert.equal((await call('custom','patch','/product-groups/'+group.id,{active:false})).status,200);
 assert.ok((await call('custom','get','/products')).body.some(p=>p.id===product.id&&!p.active));
 assert.equal((await call('custom','get','/products/'+product.id+'/photo')).status,200);
 await call('admin','patch','/users/'+users.custom.id,{permissions:['orders','plant']});await login('custom');
 assert.equal((await call('custom','post','/product-groups',{name:'No permitido',presentations:[]})).status,403);assert.equal((await call('custom','get','/product-groups')).status,403);
 assert.equal((await call('custom','put','/prices',{clientId:users.client.id,prices:[{productId:product.id,price:1}]})).status,403);
 }finally{await call('admin','patch','/users/'+users.custom.id,{permissions:['orders','plant']});await login('custom');}
});

test('Clientes y geografía suman solo pedidos aceptados y omiten coordenadas vencidas sin perder ventas',async()=>{
 const client=(await call('admin','post','/users',{name:'Cliente BI prueba',email:'bi-report@demo.test',role:'client'})).body;
 const branch=(await call('admin','post','/branches',{clientId:client.id,address:'Sucursal BI',city:'Ciudad BI prueba',lat:7.02,lng:-73.04})).body;
 const payload={...body,credit:false,paymentMethod:'online',clientId:client.id,branchId:branch.id};
 const accepted=await call('admin','post','/orders',payload,randomUUID());assert.equal(accepted.status,200,JSON.stringify(accepted.body));
 assert.equal((await call('admin','post','/orders/'+accepted.body.id+'/action',{action:'confirm'})).status,200);
 assert.equal((await call('admin','post','/orders',payload,randomUUID())).status,200);
 const rejected=await call('admin','post','/orders',payload,randomUUID());assert.equal((await call('admin','post','/orders/'+rejected.body.id+'/action',{action:'reject'})).status,200);
 const day=new Date(accepted.body.window_start).toISOString().slice(0,10),path='/analytics?from='+day+'&to='+day;
 const report=(await call('admin','get',path)).body,customer=report.customers.find(c=>c.id===client.id),geo=report.geography.find(g=>g.city==='Ciudad BI prueba');
 assert.equal(customer.count,1);assert.equal(Number(customer.total),Number(accepted.body.total));assert.equal(geo.count,1);assert.equal(Number(geo.total),Number(customer.total));assert.ok(Math.abs(Number(geo.lat)-7.02)<0.00001);
 assert.equal(report.geography.reduce((n,g)=>n+g.count,0)+report.unmappedOrders,report.totals.accepted);
 assert.equal(report.customers.reduce((n,c)=>n+Number(c.total),0),Number(report.totals.accepted_total));
 await pool.query("UPDATE branches SET location_expires_at=now()-interval '1 hour' WHERE id=$1",[branch.id]);await pool.query("UPDATE orders SET delivery_location_expires_at=now()-interval '1 hour' WHERE id=$1",[accepted.body.id]);
 const expired=(await call('admin','get',path)).body;assert.ok(!expired.geography.some(g=>g.city==='Ciudad BI prueba'));assert.equal(expired.unmappedOrders,report.unmappedOrders+1);assert.deepEqual(expired.customers,report.customers);
 assert.equal((await call('client','get',path)).status,403);
});

test('Abonos del cliente: comprobante, aislamiento, revisión, rechazo y aplicación única', async()=>{
 const created=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online'},randomUUID());assert.equal(created.status,200,JSON.stringify(created.body));
 assert.equal((await call('admin','post',`/orders/${created.body.id}/action`,{action:'confirm'})).status,200);
 const account=async()=> (await call('client','get','/credit-accounts')).body.find(a=>a.id===users.client.id);
 const before=await account();assert.ok(Number(before.available_to_pay)>=200);
 const payload={clientId:users.client.id,method:'nequi',amount:100,receiptPhoto:testProof};
 assert.equal((await call('client','post','/payments',{...payload,receiptPhoto:undefined},randomUUID())).status,400);
 assert.equal((await call('client','post','/payments',{...payload,method:'cash'},randomUUID())).status,400);
 assert.equal((await call('client','post','/payments',{...payload,clientId:users.owner.id},randomUUID())).status,403);
 assert.equal((await call('client','post','/payments',{...payload,allocations:[]},randomUUID())).status,400);
 const key=randomUUID(),sent=await call('client','post','/payments',payload,key);assert.equal(sent.status,200,JSON.stringify(sent.body));
 assert.equal((await call('client','post','/payments',payload,key)).body.id,sent.body.id);
 const waiting=await account();assert.equal(Number(waiting.balance),Number(before.balance));assert.equal(Number(waiting.credit_used),Number(before.credit_used));assert.equal(Number(waiting.pending),Number(before.pending)+100);
 const mine=await call('client','get','/payments?page=0&pageSize=1');assert.equal(mine.status,200);assert.equal(mine.body.rows.length,1);assert.equal(mine.body.rows[0].client_id,users.client.id);
 const other=await call('owner','get',`/payments?page=0&clientId=${users.client.id}`);assert.equal(other.body.total,0);
 assert.equal((await call('owner','get',`/payments/${sent.body.id}/proof`)).status,404);
 assert.equal((await call('client','get',`/payments/${sent.body.id}/proof`)).status,200);
 assert.equal((await call('client','post',`/payments/${sent.body.id}/verify`)).status,403);
 assert.equal((await call('admin','post',`/payments/${sent.body.id}/reject`,{})).status,400);
 assert.equal((await call('admin','post',`/payments/${sent.body.id}/reject`,{reason:'Soporte no corresponde'})).status,200);
 assert.equal((await call('admin','post',`/payments/${sent.body.id}/verify`)).status,409);
 const afterReject=await account();assert.equal(Number(afterReject.pending),Number(before.pending));assert.equal(Number(afterReject.balance),Number(before.balance));
 const pending=await call('admin','get',`/payments?page=0&pending=true&clientId=${users.client.id}`);assert.ok(!pending.body.rows.some(p=>p.id===sent.body.id));
 const resend=await call('client','post','/payments',payload,randomUUID());assert.equal(resend.status,200);
 const results=await Promise.all([call('admin','post',`/payments/${resend.body.id}/verify`),call('admin','post',`/payments/${resend.body.id}/verify`)]);assert.ok(results.every(r=>r.status===200));
 const after=await account();assert.equal(Number(after.balance),Number(before.balance)-100);assert.equal(Number(after.pending),Number(before.pending));
 assert.equal((await call('admin','post',`/payments/${resend.body.id}/reject`,{reason:'No'})).status,409);
 const summary=await call('client','get',`/credit-accounts/${users.client.id}/summary`);assert.equal(summary.status,200,JSON.stringify(summary.body));assert.ok(summary.body.orders>0);assert.ok(Array.isArray(summary.body.monthly));assert.equal((await call('owner','get',`/credit-accounts/${users.client.id}/summary`)).status,404);
 const history=await call('client','get',`/credit-accounts/${users.client.id}/orders?page=0&pageSize=100`);assert.equal(history.status,200);assert.ok(history.body.rows.every(o=>o.status));
 assert.equal((await call('client','get','/payments?page=-1')).status,400);
 await pool.query("INSERT INTO users(id,email,name,role,client_account_id,can_view_portfolio) VALUES($1,'paymentmember@demo.test','Gestor de cartera','client_member',$2,false)",[randomUUID(),users.client.id]);await login('paymentmember');
 assert.equal((await call('paymentmember','get','/payments?page=0')).status,403);
 assert.equal((await call('paymentmember','get',`/credit-accounts/${users.client.id}/summary`)).status,403);
 assert.equal((await call('paymentmember','get',`/payments/${sent.body.id}/proof`)).status,403);
 assert.equal((await call('paymentmember','post','/payments',payload,randomUUID())).status,403);
 await pool.query('UPDATE users SET can_view_portfolio=true WHERE id=$1',[users.paymentmember.id]);
 assert.equal((await call('paymentmember','get',`/payments/${sent.body.id}/proof`)).status,200);
 assert.equal((await call('paymentmember','get',`/payments?page=0&clientId=${users.owner.id}`)).body.total,0);
});

test('Cantidades de cartera separan unidades, preservan la unidad histórica y omiten pedidos sin entregar',async()=>{
 const group=await call('admin','post','/product-groups',{name:'Comparación de cantidades',presentations:[{label:'Natural',units:[{unit:'kg',price:10000},{unit:'Caja',price:30000}]}]});assert.equal(group.status,200,JSON.stringify(group.body));
 const variants=(await call('admin','get',`/product-groups/${group.body.id}`)).body.variants;
 const kg=variants.find(p=>p.unit==='kg'),box=variants.find(p=>p.unit==='Caja');
 const make=async(qty)=>{const made=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online',items:[{productId:kg.id,quantity:qty},{productId:box.id,quantity:3}]},randomUUID());assert.equal(made.status,200,JSON.stringify(made.body));return made.body;};
 const delivered=await make(2);assert.equal((await call('admin','post',`/orders/${delivered.id}/action`,{action:'confirm'})).status,200);await pool.query("UPDATE orders SET status='delivered' WHERE id=$1",[delivered.id]);
 await make(100);
 await pool.query("UPDATE products SET unit='Unidad renombrada' WHERE id=$1",[box.id]);
 const summary=await call('client','get',`/credit-accounts/${users.client.id}/summary`);assert.equal(summary.status,200,JSON.stringify(summary.body));
 const quantities=summary.body.products.filter(p=>p.name.includes('Comparación de cantidades'));
 assert.equal(quantities.length,2,JSON.stringify(summary.body.products));assert.equal(Number(quantities.find(p=>p.unit==='kg').quantity),2);assert.equal(Number(quantities.find(p=>p.unit==='Caja').quantity),3);
 const history=await call('client','get',`/credit-accounts/${users.client.id}/orders?page=0&pageSize=100`);assert.ok(history.body.rows.find(o=>o.id===delivered.id).window_end);
 const other=await call('owner','get',`/credit-accounts/${users.owner.id}/summary`);assert.ok(!other.body.products.some(p=>p.name.includes('Comparación de cantidades')));
});

test('Módulos globales conservan valores anteriores y protegen inventario en servidor',async()=>{
 const cfg=(await call('admin','get','/settings')).body;
 assert.equal(cfg.enabledModules.inventory,false);assert.ok(Object.entries(cfg.enabledModules).every(([k,v])=>k==='inventory'||v===true));
 assert.equal((await call('admin','get','/inventory')).status,403);
 assert.equal((await call('client','put','/settings/modules',{enabledModules:{inventory:true}})).status,403);
 assert.equal((await call('admin','put','/settings/modules',{enabledModules:{unknown:true}})).status,400);
 assert.equal((await call('admin','put','/settings/modules',{enabledModules:{inventory:true,catalog:false,recurrences:false}})).status,200);
 assert.equal((await call('admin','post','/products',{name:'No',presentation:'No',unit:'kg',price:100})).status,403);
 assert.equal((await call('admin','get','/schedules')).status,403);
 assert.equal((await call('admin','get','/products')).status,200);
 assert.equal((await call('admin','put','/settings',cfg)).status,200);
 assert.equal((await call('admin','get','/settings')).body.enabledModules.inventory,true);
 assert.equal((await call('admin','get','/settings')).body.enabledModules.catalog,false);
 assert.equal((await call('admin','put','/settings/modules',{enabledModules:{catalog:true,recurrences:true}})).status,200);
 assert.equal((await call('client','get','/inventory')).status,403);
});

test('Compras por proveedor, madurez y rendimiento interno sin alterar la creación o aceptación de pedidos',async()=>{
 const created=await call('admin','post','/product-groups',{name:'Piña inventario',hasLoss:true,presentations:[{label:'Picada',units:[{unit:'kg',price:10000}]}]});assert.equal(created.status,200,JSON.stringify(created.body));
 const product=(await call('admin','get',`/product-groups/${created.body.id}`)).body.variants[0];
 const rule={productId:product.id,rawUnit:'kg',rawQuantity:37.5,outputQuantity:31.25,maturity:'madura',active:true};assert.equal((await call('admin','put','/inventory/rules',rule)).status,200);
 const purchase={kind:'purchase',unit:'kg',quantity:37.5,totalCost:10000000,supplierName:'Proveedor inventario',maturity:'madura',notes:'Ingreso de prueba'};
 const key=randomUUID(),received=await call('admin','post','/inventory/movements',purchase,key);assert.equal(received.status,200,JSON.stringify(received.body));assert.equal((await call('admin','post','/inventory/movements',purchase,key)).body.id,received.body.id);
 const summary=async()=>{const r=await call('admin','get','/inventory');assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};assert.equal(Number((await summary()).stock[0].quantity),37.5);
 const supplier=(await summary()).suppliers.find(s=>s.name==='Proveedor inventario');assert.ok(supplier);
 const make=async(qty)=>{const r=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online',items:[{productId:product.id,quantity:qty}]},randomUUID());assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const first=await make(1);assert.equal(Number((await summary()).stock[0].quantity),37.5);
 assert.equal((await call('admin','post',`/orders/${first.id}/action`,{action:'confirm'})).status,200);assert.equal(Number((await summary()).stock[0].quantity),36.3);
 assert.equal((await call('admin','post',`/orders/${first.id}/action`,{action:'confirm'})).status,409);assert.equal(Number((await summary()).stock[0].quantity),36.3);
 assert.equal((await call('admin','put','/inventory/rules',{...rule,rawQuantity:50,outputQuantity:1})).status,200);
 const second=await make(2);assert.equal((await call('admin','post',`/orders/${second.id}/action`,{action:'confirm'})).status,200);assert.equal(Number((await summary()).stock[0].quantity),33.9);
 assert.equal((await call('admin','post',`/orders/${second.id}/action`,{action:'cancel',reason:'Antes de preparar'})).status,200);assert.equal(Number((await summary()).stock[0].quantity),36.3);
 const oversized=await make(100);assert.equal((await call('admin','post',`/orders/${oversized.id}/action`,{action:'confirm'})).status,200);assert.equal(Number((await summary()).stock[0].quantity),36.3);assert.ok((await summary()).pending.some(p=>p.order_id===oversized.id));
 const missing=await call('admin','post','/inventory/movements',{...purchase,quantity:200,maturity:'verde',yields:[]},randomUUID());assert.equal(missing.status,200);
 assert.equal((await call('admin','post','/inventory/reconcile',{orderId:oversized.id})).status,200);assert.ok((await summary()).pending.some(p=>p.order_id===oversized.id));
 assert.equal((await call('admin','put',`/inventory/lots/${missing.body.id}`,{maturity:'verde',yields:[{productId:product.id,rawQuantity:2,outputQuantity:1}]})).status,200);
 assert.equal((await call('admin','post','/inventory/reconcile',{orderId:oversized.id})).status,200);assert.ok(!(await summary()).pending.some(p=>p.order_id===oversized.id));
 const effect=(await pool.query('SELECT * FROM inventory_order_effects WHERE order_id=$1',[oversized.id])).rows[0];assert.ok(effect.details.some(d=>d.maturity==='madura'&&d.ratio===1.2));assert.ok(effect.details.some(d=>d.maturity==='verde'&&d.ratio===2));
 const before=Number((await summary()).stock[0].quantity);assert.equal((await call('admin','post','/inventory/reconcile',{orderId:oversized.id})).status,200);assert.equal(Number((await summary()).stock[0].quantity),before);
 assert.equal((await call('admin','post','/inventory/movements',{kind:'waste',unit:'kg',quantity:1,notes:'Pérdida por madurez'},randomUUID())).status,200);assert.equal(Number((await summary()).stock[0].quantity),Math.round((before-1)*1000)/1000);
 assert.equal((await call('admin','post','/inventory/movements',{kind:'consumption',unit:'kg',quantity:99999,notes:'Salida'},randomUUID())).status,409);
 const history=await call('admin','get',`/inventory/movements?page=0&pageSize=2&supplierId=${supplier.id}`);assert.equal(history.status,200);assert.equal(history.body.rows.length,2);assert.equal(history.body.total,2);
 const denied=await call('client','post','/inventory/movements',purchase,randomUUID());assert.equal(denied.status,403);
 await pool.query("INSERT INTO users(id,email,name,role,permissions) VALUES($1,'stockstaff@demo.test','Inventario personalizado','custom','[\"inventory\"]')",[randomUUID()]);await login('stockstaff');assert.equal((await call('stockstaff','get','/inventory')).status,200);assert.equal((await call('stockstaff','get','/payments')).status,403);assert.equal((await call('stockstaff','put','/settings/modules',{enabledModules:{inventory:false}})).status,403);
 assert.equal((await call('admin','put','/settings/modules',{enabledModules:{inventory:false}})).status,200);assert.equal((await call('stockstaff','get','/inventory')).status,403);
});

test('Inventario de catálogo separado, descuento idempotente, cancelación y conciliación sin frenar pedidos',async()=>{
 assert.equal((await call('admin','put','/settings/modules',{enabledModules:{inventory:true}})).status,200);
 const group=await call('admin','post','/product-groups',{name:'Panela inventario directo',presentations:[{label:'Tradicional',units:[{unit:'Caja',price:30000},{unit:'kg',price:10000}]}]});assert.equal(group.status,200);
 const variants=(await call('admin','get',`/product-groups/${group.body.id}`)).body.variants,box=variants.find(p=>p.unit==='Caja'),kg=variants.find(p=>p.unit==='kg');
 const balance=async(id)=>Number((await call('admin','get','/inventory')).body.catalogStock.find(p=>p.product_id===id).quantity);
 const rawBefore=Number((await call('admin','get','/inventory')).body.stock[0].quantity);
 const purchase={kind:'purchase',productId:box.id,unit:'Caja',quantity:10,totalCost:100000,supplierName:'Proveedor panela',notes:'Prueba'};
 const key=randomUUID(),received=await call('admin','post','/inventory/movements',purchase,key);assert.equal(received.status,200,JSON.stringify(received.body));assert.equal((await call('admin','post','/inventory/movements',purchase,key)).body.id,received.body.id);assert.equal(await balance(box.id),10);assert.equal(await balance(kg.id),0);
 assert.equal((await call('admin','post','/inventory/movements',{...purchase,unit:'kg'},randomUUID())).status,400);
 assert.equal((await call('admin','post','/inventory/movements',{...purchase,quantity:1.5},randomUUID())).status,400);
 const make=async(qty)=>{const r=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online',items:[{productId:box.id,quantity:qty}]},randomUUID());assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const first=await make(3);assert.equal(await balance(box.id),10);
 assert.equal((await call('admin','post',`/orders/${first.id}/action`,{action:'confirm'})).status,200);assert.equal(await balance(box.id),7);
 assert.equal((await call('admin','post','/inventory/reconcile',{orderId:first.id})).status,200);assert.equal(await balance(box.id),7);
 assert.equal((await call('admin','post',`/orders/${first.id}/action`,{action:'cancel',reason:'Antes de preparar'})).status,200);assert.equal(await balance(box.id),10);
 const shortage=await make(12);assert.equal((await call('admin','post',`/orders/${shortage.id}/action`,{action:'confirm'})).status,200);assert.equal(await balance(box.id),10);assert.ok((await call('admin','get','/inventory')).body.pending.some(p=>p.order_id===shortage.id));
 assert.equal((await call('admin','post','/inventory/movements',{...purchase,quantity:5},randomUUID())).status,200);
 assert.equal((await call('admin','post','/inventory/reconcile',{orderId:shortage.id})).status,200);assert.equal(await balance(box.id),3);
 assert.equal(Number((await call('admin','get','/inventory')).body.stock[0].quantity),rawBefore);
 const history=await call('admin','get',`/inventory/movements?productId=${box.id}&pageSize=100`);assert.equal(history.status,200,JSON.stringify(history.body));assert.equal(history.body.total,5);assert.ok(history.body.rows.every(r=>r.measurement_unit==='Caja'&&r.product_name.includes('Panela')));
 assert.equal((await call('admin','post','/inventory/movements',{kind:'waste',productId:box.id,unit:'Caja',quantity:1,notes:'Caja dañada'},randomUUID())).status,200);assert.equal(await balance(box.id),2);
 await pool.query('UPDATE catalog_products SET has_loss=true WHERE id=$1',[group.body.id]);
 assert.equal((await call('admin','put','/inventory/rules',{productId:kg.id,maturity:'madura',lossKgPerKg:0.2,active:true})).status,200);
 const rule=(await call('admin','get','/inventory')).body.rules.find(r=>r.product_id===kg.id);assert.equal(Number(rule.raw_kg),1);assert.equal(Number(rule.output_quantity),0.8);
 assert.equal((await call('admin','post','/inventory/movements',{...purchase,productId:kg.id,unit:'kg'},randomUUID())).status,409);
 assert.equal((await call('admin','put','/inventory/rules',{productId:kg.id,maturity:'madura',lossKgPerKg:1,active:true})).status,400);
 const raw=await call('admin','post','/inventory/movements',{kind:'purchase',unit:'kg',quantity:5,totalCost:100000,supplierName:'Proveedor fruta',maturity:'madura'},randomUUID());assert.equal(raw.status,200,JSON.stringify(raw.body));
 const lot=(await pool.query('SELECT yields FROM inventory_lots WHERE id=$1',[raw.body.id])).rows[0];assert.equal(Number(lot.yields.find(r=>r.product_id===kg.id).output_quantity),0.8);
 await call('admin','put','/inventory/rules',{productId:kg.id,maturity:'madura',lossKgPerKg:0.1,active:true});
 assert.equal(Number((await pool.query('SELECT yields FROM inventory_lots WHERE id=$1',[raw.body.id])).rows[0].yields.find(r=>r.product_id===kg.id).output_quantity),0.8);
 await call('admin','put','/settings/modules',{enabledModules:{inventory:false}});
});

test('Un saldo en kg por producto del catálogo, compra simple y descuento compartido de kilo, libra y arroba',async()=>{
 await call('admin','put','/settings/modules',{enabledModules:{inventory:true}});
 const group=await call('admin','post','/product-groups',{name:'Azúcar unificada',presentations:[{label:'Blanca',units:[{unit:'kg',price:10000},{unit:'lb',price:6000},{unit:'arroba',price:100000},{unit:'Caja',price:40000}]}]});assert.equal(group.status,200);
 const variants=(await call('admin','get',`/product-groups/${group.body.id}`)).body.variants;
 const kg=variants.find(v=>v.unit==='kg'),lb=variants.find(v=>v.unit==='lb'),ar=variants.find(v=>v.unit==='arroba'),box=variants.find(v=>v.unit==='Caja');
 const summary=async()=> (await call('admin','get','/inventory')).body;
 let rows=(await summary()).catalogGroups.filter(g=>g.id===group.body.id);assert.equal(rows.length,1);assert.equal(Number(rows[0].quantity),0);
 const purchase={kind:'purchase',catalogProductId:group.body.id,unit:'kg',quantity:100,totalCost:100000,supplierName:'Proveedor azúcar'};
 const key=randomUUID();assert.equal((await call('admin','post','/inventory/movements',purchase,key)).status,200);assert.equal((await call('admin','post','/inventory/movements',purchase,key)).status,200);
 const balance=async()=>Number((await summary()).catalogGroups.find(g=>g.id===group.body.id).quantity);
 assert.equal(await balance(),100);
 const make=async(items)=>{const r=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online',items},randomUUID());assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const first=await make([{productId:kg.id,quantity:2},{productId:lb.id,quantity:4},{productId:ar.id,quantity:1}]);
 assert.equal((await call('admin','post',`/orders/${first.id}/action`,{action:'confirm'})).status,200);assert.equal(await balance(),83.5);
 await call('admin','post','/inventory/reconcile',{orderId:first.id});assert.equal(await balance(),83.5);
 await call('admin','post',`/orders/${first.id}/action`,{action:'cancel',reason:'Reponer'});assert.equal(await balance(),100);
 const boxed=await make([{productId:box.id,quantity:2}]);assert.equal((await call('admin','post',`/orders/${boxed.id}/action`,{action:'confirm'})).status,200);assert.equal(await balance(),100);assert.ok((await summary()).pending.some(p=>p.order_id===boxed.id));
 assert.equal((await call('admin','put','/inventory/equivalences',{productId:box.id,kgPerUnit:5})).status,200);
 await call('admin','post','/inventory/reconcile',{orderId:boxed.id});assert.equal(await balance(),90);
 const history=await call('admin','get',`/inventory/movements?productId=${group.body.id}`);assert.equal(history.status,200,JSON.stringify(history.body));assert.ok(history.body.total>=4);
 const pineapple=await call('admin','post','/product-groups',{name:'Piña merma agrupada',hasLoss:true,presentations:[{label:'Picada',units:[{unit:'kg',price:10000},{unit:'lb',price:5000},{unit:'arroba',price:100000}]}]});
 const pv=(await call('admin','get',`/product-groups/${pineapple.body.id}`)).body.variants;
 const pk=pv.find(v=>v.unit==='kg');assert.equal((await call('admin','put','/inventory/rules',{productId:pk.id,maturity:'verde',lossKgPerKg:0.2,active:true})).status,200);
 const rules=(await summary()).rules.filter(r=>r.catalog_product_id===pineapple.body.id);assert.equal(rules.length,3);assert.equal(Number(rules.find(r=>r.unit==='lb').output_quantity),1.6);
 const newProduct=await call('admin','post','/product-groups',{name:'Producto nuevo automático',presentations:[{label:'Natural',units:[{unit:'kg',price:100}]}]});assert.equal((await summary()).catalogGroups.filter(g=>g.id===newProduct.body.id).length,1);
 await call('admin','put','/settings/modules',{enabledModules:{inventory:false}});
});

test('Catálogo habilita merma por producto y apagarla conserva los consumos anteriores',async()=>{
 await call('admin','put','/settings/modules',{enabledModules:{inventory:true}});
 const draft={name:'Fruta con merma opcional',presentations:[{label:'Natural',units:[{unit:'kg',price:10000}]}]};
 const created=await call('admin','post','/product-groups',draft);assert.equal(created.status,200,JSON.stringify(created.body));
 let detail=(await call('admin','get',`/product-groups/${created.body.id}`)).body;const variant=detail.variants[0];assert.equal(detail.has_loss,false);
 const rule={productId:variant.id,maturity:'en_punto',lossKgPerKg:0.2,active:true};assert.equal((await call('admin','put','/inventory/rules',rule)).status,409);
 const update=async(flag)=>call('admin','put',`/product-groups/${created.body.id}`,{...draft,hasLoss:flag,presentations:[{label:'Natural',units:[{id:variant.id,unit:'kg',price:10000}]}]});
 assert.equal((await update(true)).status,200);assert.equal((await call('admin','get',`/product-groups/${created.body.id}`)).body.has_loss,true);assert.equal((await call('admin','put','/inventory/rules',rule)).status,200);
 const purchase=await call('admin','post','/inventory/movements',{kind:'purchase',catalogProductId:created.body.id,unit:'kg',quantity:10,totalCost:100000,supplierName:'Proveedor fruta'},randomUUID());assert.equal(purchase.status,200,JSON.stringify(purchase.body));
 const balance=async()=>Number((await call('admin','get','/inventory')).body.catalogGroups.find(g=>g.id===created.body.id).quantity);
 const make=async()=>{const r=await call('client','post','/orders',{...body,credit:false,paymentMethod:'online',items:[{productId:variant.id,quantity:1}]},randomUUID());assert.equal(r.status,200);return r.body;};
 const first=await make();assert.equal((await call('admin','post',`/orders/${first.id}/action`,{action:'confirm'})).status,200);assert.equal(await balance(),8.75);
 assert.equal((await update(false)).status,200);const second=await make();assert.equal((await call('admin','post',`/orders/${second.id}/action`,{action:'confirm'})).status,200);assert.equal(await balance(),7.75);
 assert.equal((await call('admin','post',`/orders/${first.id}/action`,{action:'cancel',reason:'Reponer'})).status,200);assert.equal(await balance(),9);
 assert.equal((await call('admin','put','/inventory/rules',rule)).status,409);
 const cfg=(await call('admin','get','/inventory')).body;assert.equal(cfg.products.find(p=>p.id===variant.id).has_loss,false);
 assert.equal((await call('client','put',`/product-groups/${created.body.id}`,{...draft,hasLoss:true})).status,403);
 await call('admin','put','/settings/modules',{enabledModules:{inventory:false}});
});

test('Sugerencia detecta pedidos manuales iguales, respeta propietario y cliente Programa sin aceptar su pedido',async()=>{
 await call('admin','put','/settings/modules',{enabledModules:{orders:true,recurrences:true}});
 const group=await call('admin','post','/product-groups',{name:'Predicción de frecuencia',presentations:[{label:'Natural',units:[{unit:'kg',price:10000}]}]});assert.equal(group.status,200);
 const product=(await call('admin','get',`/product-groups/${group.body.id}`)).body.variants[0];
 const payload={...body,credit:false,paymentMethod:'online',items:[{productId:product.id,quantity:2}]};
 const pending=await call('client','post','/orders',payload,randomUUID());assert.equal(pending.status,200,JSON.stringify(pending.body));
 const clone=async(days,status='confirmed',source='manual')=>{
  const id=randomUUID(),start=new Date(+new Date(pending.body.window_start)-days*86400000).toISOString(),end=new Date(+new Date(pending.body.window_end)-days*86400000).toISOString();
  await pool.query("INSERT INTO orders SELECT (jsonb_populate_record(NULL::orders,to_jsonb(o)||$2::jsonb)).* FROM orders o WHERE o.id=$1",[pending.body.id,JSON.stringify({id,status,window_start:start,window_end:end})]);
  await pool.query('INSERT INTO items SELECT $1,product_id,name,quantity,price FROM items WHERE order_id=$2',[id,pending.body.id]);
  await pool.query("INSERT INTO audit(order_id,actor_id,action,details) VALUES($1,$2,'created',$3)",[id,users.client.id,{source}]);return id;
 };
 for(const gap of [7,14,21])await clone(gap);

 {const r=await call('client','post','/schedules/suggestion',{orderId:pending.body.id});assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.suggestion,null);}
 await clone(28);await clone(3,'confirmed','recurrence');await clone(2,'rejected');
 const found=await call('client','post','/schedules/suggestion',{orderId:pending.body.id});assert.equal(found.status,200,JSON.stringify(found.body));assert.equal(found.body.suggestion.frequency,'weekly');assert.equal(found.body.suggestion.evidenceCount,4);
 assert.equal((await call('owner','post','/schedules/suggestion',{orderId:pending.body.id})).status,404);
 assert.equal((await call('preparation','post','/schedules/suggestion',{orderId:pending.body.id})).status,403);
 assert.equal((await call('client','post','/schedules/suggestion',{...payload,clientId:users.owner.id})).status,403);
 assert.equal((await call('client','post','/schedules/suggestion',{...payload,items:[{productId:product.id,quantity:3}]})).body.suggestion,null);
 const programmed=await call('client','post','/orders',{...payload,recurrence:found.body.suggestion},randomUUID());assert.equal(programmed.status,200,JSON.stringify(programmed.body));assert.equal(programmed.body.status,'pending');
 const scheduled=(await call('client','get','/schedules')).body.find(s=>s.source_order_id===programmed.body.id);assert.ok(scheduled);assert.ok(String(scheduled.next_day).slice(0,10)>String(payload.start).slice(0,10));
 const hidden=(await call('admin','post','/schedules/suggestion',{orderId:pending.body.id})).body;assert.equal(hidden.suggestion,null);assert.equal(hidden.alreadyScheduled,true);
 const countBefore=Number((await pool.query('SELECT count(*) n FROM orders')).rows[0].n);
 assert.equal((await call('client','post','/orders',{...payload,recurrence:found.body.suggestion},randomUUID())).status,409);assert.equal(Number((await pool.query('SELECT count(*) n FROM orders')).rows[0].n),countBefore);
});

test('Programar de administración es atómico, idempotente y disponible al rol personalizado con Pedidos',async()=>{
 const group=await call('admin','post','/product-groups',{name:'Programación administrativa',presentations:[{label:'Natural',units:[{unit:'kg',price:10000}]}]});const product=(await call('admin','get',`/product-groups/${group.body.id}`)).body.variants[0];
 const payload={...body,credit:false,paymentMethod:'online',items:[{productId:product.id,quantity:1}]};
 const make=async()=>{const r=await call('client','post','/orders',payload,randomUUID());assert.equal(r.status,200);return r.body;};
 const order=await make();
 for(const days of [1,2,3,4]){
  const id=randomUUID();await pool.query("INSERT INTO orders SELECT (jsonb_populate_record(NULL::orders,to_jsonb(o)||$2::jsonb)).* FROM orders o WHERE o.id=$1",[order.id,JSON.stringify({id,status:'delivered',window_start:new Date(+new Date(order.window_start)-days*86400000).toISOString(),window_end:new Date(+new Date(order.window_end)-days*86400000).toISOString()})]);
  await pool.query('INSERT INTO items SELECT $1,product_id,name,quantity,price FROM items WHERE order_id=$2',[id,order.id]);
 }
 const suggestionReply=await call('admin','post','/schedules/suggestion',{orderId:order.id});assert.equal(suggestionReply.status,200,JSON.stringify(suggestionReply.body));const suggestion=suggestionReply.body.suggestion;assert.ok(suggestion);assert.equal(suggestion.intervalDays,1);
 assert.equal((await call('client','post',`/orders/${order.id}/action`,{action:'confirm',program:true,recurrence:suggestion})).status,403);
 const invalid=await call('admin','post',`/orders/${order.id}/action`,{action:'confirm',program:true,recurrence:{...suggestion,endDay:suggestion.baseDay}});assert.equal(invalid.status,400,JSON.stringify(invalid.body));assert.equal((await pool.query('SELECT status FROM orders WHERE id=$1',[order.id])).rows[0].status,'pending');assert.equal((await pool.query('SELECT 1 FROM invoices WHERE order_id=$1',[order.id])).rowCount,0);
 await pool.query("INSERT INTO users(id,email,name,role,permissions) VALUES($1,'suggeststaff@demo.test','Programador','custom','[\"orders\"]')",[randomUUID()]);await login('suggeststaff');
 const response=await Promise.all([call('suggeststaff','post',`/orders/${order.id}/action`,{action:'confirm',program:true,recurrence:suggestion}),call('suggeststaff','post',`/orders/${order.id}/action`,{action:'confirm',program:true,recurrence:suggestion})]);assert.ok(response.every(r=>r.status===200),JSON.stringify(response.map(r=>r.body)));assert.equal(response[0].body.scheduleId,response[1].body.scheduleId);
 assert.equal((await pool.query('SELECT 1 FROM invoices WHERE order_id=$1',[order.id])).rowCount,1);assert.equal((await pool.query('SELECT 1 FROM order_schedules WHERE source_order_id=$1',[order.id])).rowCount,1);
 assert.ok((await call('client','get','/notifications')).body.some(n=>n.title.includes('programado')));
});

test('Usuarios se restauran antes de 20 días y después se borran o quedan solo como referencia anónima',async()=>{
 const create=async(email)=>{const r=await call('admin','post','/users',{email,name:'Perfil para eliminar',role:'client'});assert.equal(r.status,200);return r.body;};
 const fresh=await create('retentionfresh@demo.test');assert.equal((await call('admin','delete','/users/'+fresh.id)).status,200);
 const deadline=(await call('admin','get','/users')).body.find(u=>u.id===fresh.id);assert.ok(deadline.purge_at);
 assert.equal((await call('admin','patch','/users/'+fresh.id,{active:true,restore:true})).status,200);
 assert.equal((await pool.query('SELECT deleted_at FROM users WHERE id=$1',[fresh.id])).rows[0].deleted_at,null);
 await call('admin','delete','/users/'+fresh.id);await pool.query("UPDATE users SET deleted_at=now()-interval '21 days' WHERE id=$1",[fresh.id]);
 assert.equal((await call('admin','patch','/users/'+fresh.id,{active:true,restore:true})).status,409);
 const historical=await create('retentionhistory@demo.test');
 const branchId=randomUUID();await pool.query("INSERT INTO branches(id,client_id,address,city) VALUES($1,$2,'Referencia histórica','Bucaramanga')",[branchId,historical.id]);
 await pool.query("UPDATE users SET google_sub='old-sub',avatar_url='https://example.test/avatar' WHERE id=$1",[historical.id]);
 await call('admin','delete','/users/'+historical.id);await pool.query("UPDATE users SET deleted_at=now()-interval '20 days 1 minute' WHERE id=$1",[historical.id]);
 const waiting=await create('retentionwait@demo.test');await call('admin','delete','/users/'+waiting.id);await pool.query("UPDATE users SET deleted_at=now()-interval '19 days' WHERE id=$1",[waiting.id]);
 const {purgeExpiredUsers}=await import('../dist-server/user-retention.js');assert.ok(await purgeExpiredUsers(true)>=2);
 assert.equal((await pool.query('SELECT id FROM users WHERE id=$1',[fresh.id])).rowCount,0);
 const stub=(await pool.query('SELECT * FROM users WHERE id=$1',[historical.id])).rows[0];assert.ok(stub.purged_at);assert.equal(stub.name,'Usuario eliminado');assert.notEqual(stub.email,'retentionhistory@demo.test');assert.equal(stub.google_sub,null);assert.equal(stub.avatar_url,null);assert.equal(stub.active,false);
 assert.equal((await pool.query('SELECT 1 FROM branches WHERE id=$1',[branchId])).rowCount,1);
 assert.ok(!(await call('admin','get','/users')).body.some(u=>u.id===historical.id));assert.equal((await call('admin','patch','/users/'+historical.id,{active:true,restore:true})).status,404);
 assert.ok((await pool.query('SELECT * FROM users WHERE id=$1',[waiting.id])).rows[0].deleted_at);assert.equal(await purgeExpiredUsers(true),0);
});

test('Solo administración elimina jornadas sin pedidos, con o sin cierre contable',async()=>{
 const day='2002-03-04',empty='2002-03-05',openEmpty='2099-03-06';
 const order=(await pool.query('SELECT * FROM orders LIMIT 1')).rows[0];assert.ok(order);
 const id=randomUUID();await pool.query("INSERT INTO orders SELECT (jsonb_populate_record(NULL::orders,to_jsonb(o)||$2::jsonb)).* FROM orders o WHERE o.id=$1",[order.id,JSON.stringify({id,status:'delivered',operation_day:day,sale_day:day,window_start:day+'T12:00:00Z',window_end:day+'T13:00:00Z',courier_id:null,delivered_by:null})]);
 await pool.query("INSERT INTO business_days(day,closed_at,intake_closed_at) VALUES($1,now(),now()),($2,now(),now()) ON CONFLICT(day) DO UPDATE SET closed_at=now(),intake_closed_at=now()",[day,empty]);
 const courier=(await pool.query("SELECT id FROM users WHERE role='courier' LIMIT 1")).rows[0].id;
 await pool.query('INSERT INTO settlements(id,courier_id,day,expected_cash,received_cash,verified_transfers) VALUES($1,$2,$3,0,0,0)',[randomUUID(),courier,empty]);
 assert.equal((await call('client','delete','/business-days/'+empty,{confirmation:empty})).status,403);
 assert.equal((await call('admin','delete','/business-days/'+empty,{})).status,400);
 assert.equal((await call('admin','delete','/business-days/'+day,{confirmation:day})).status,409);
 assert.equal((await pool.query('SELECT deleted_at FROM business_days WHERE day=$1',[day])).rows[0].deleted_at,null);
 assert.equal((await pool.query('SELECT 1 FROM orders WHERE id=$1',[id])).rowCount,1);
 assert.equal((await call('admin','delete','/business-days/'+empty,{confirmation:empty})).status,200);
 assert.equal((await call('admin','delete','/business-days/'+empty,{confirmation:empty})).status,200);
 const listed=(await call('admin','get','/business-days?page=0&pageSize=100')).body.rows;
 assert.equal(listed.find(r=>r.day===day)?.order_count,1);
 assert.equal(listed.some(r=>r.day===empty),false);
 await pool.query("INSERT INTO business_days(day) VALUES($1)",[openEmpty]);
 await pool.query('INSERT INTO settlements(id,courier_id,day,expected_cash,received_cash,verified_transfers) VALUES($1,$2,$3,0,0,0)',[randomUUID(),courier,openEmpty]);
 assert.equal((await call('admin','delete','/business-days/'+openEmpty,{confirmation:openEmpty})).status,200);
 await pool.query("INSERT INTO orders SELECT (jsonb_populate_record(NULL::orders,to_jsonb(o)||$2::jsonb)).* FROM orders o WHERE o.id=$1",[order.id,JSON.stringify({id:randomUUID(),status:'cancelled',operation_day:empty,sale_day:empty,window_start:empty+'T12:00:00Z',window_end:empty+'T13:00:00Z',courier_id:null,delivered_by:null})]);
 const {prepareDay}=await import('../dist-server/business-day.js');const c=await pool.connect();try{const cfg=(await c.query('SELECT data FROM settings WHERE id=1')).rows[0].data;await prepareDay(c,empty,cfg,true);}finally{c.release();}
 assert.equal((await pool.query('SELECT deleted_at FROM business_days WHERE day=$1',[empty])).rows[0].deleted_at,null);
 assert.equal((await call('admin','delete','/business-days/'+empty,{confirmation:empty})).status,409);
});

test('Cambiar origen sin seleccionar coordenadas retira el punto anterior y los mapas conservan dirección y ciudad',async()=>{
 const previous=(await call('admin','get','/settings')).body;
 try{
  assert.equal((await call('admin','put','/settings',{...previous,origin:'Bodega en Girón',originCity:'Girón',originLocation:{lat:7.07,lng:-73.17}})).status,200);
  let settings=(await call('admin','get','/settings')).body;assert.equal(settings.originLocation.address,'Bodega en Girón');assert.equal(settings.originLocation.city,'Girón');
  const payload={...settings,origin:'Otra bodega',originLocation:undefined};assert.equal((await call('admin','put','/settings',payload)).status,200);settings=(await call('admin','get','/settings')).body;assert.equal(settings.originLocation,null);
 }finally{await call('admin','put','/settings',previous);}
});


test("Apple: registro, reingreso, reto de un solo uso, vinculación y cuentas inactivas", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "apple-test", alg: "RS256", use: "sig" };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url, init) => String(url) === "https://appleid.apple.com/auth/keys" ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }) : originalFetch(url, init)) as typeof fetch;
  const apple = async (sub: string, email: string, cookie?: string, existingNonce?: string) => {
    const nonce = existingNonce || (await request(app).post("/api/auth/apple/challenge").set("Origin", origin).send({})).body.nonce;
    assert.match(nonce, /^[a-f0-9]{64}$/);
    const now = Math.floor(Date.now()/1000);
    const header = Buffer.from(JSON.stringify({alg:"RS256",kid:"apple-test"})).toString("base64url");
    const payload = Buffer.from(JSON.stringify({iss:"https://appleid.apple.com",aud:"com.delipina.app",sub,email,email_verified:true,nonce,iat:now,exp:now+600})).toString("base64url");
    const message = header+"."+payload;
    const credential = message+"."+sign("RSA-SHA256",Buffer.from(message),privateKey).toString("base64url");
    let r = request(app).post("/api/auth/apple").set("Origin",origin);
    if(cookie) r=r.set("Cookie",cookie);
    return {response:await r.send({credential,nonce,name:"Cliente Apple prueba"}),nonce};
  };
  try {
    const email = randomUUID()+"@privaterelay.appleid.com", sub = randomUUID();
    const first = await apple(sub,email);
    assert.equal(first.response.status,200,JSON.stringify(first.response.body));
    assert.equal(first.response.body.role,"client");
    assert.ok(first.response.headers["set-cookie"]);
    assert.equal((await apple(sub,email,undefined,first.nonce)).response.status,401);
    assert.equal((await apple(sub,email)).response.body.id,first.response.body.id);
    assert.equal((await apple(randomUUID(),"admin@demo.test")).response.status,409);
    await login("admin");
    const adminSub = randomUUID();
    const linked = await apple(adminSub,"admin-apple@privaterelay.appleid.com",users.admin.cookie);
    assert.equal(linked.response.status,200,JSON.stringify(linked.response.body));
    assert.equal(linked.response.body.id,users.admin.id);
    assert.equal(linked.response.body.role,"admin");
    assert.equal((await apple(adminSub,"admin-apple@privaterelay.appleid.com")).response.body.id,users.admin.id);
    assert.equal((await apple(sub,email,users.admin.cookie)).response.status,409);
    await pool.query("UPDATE users SET active=false WHERE id=$1",[first.response.body.id]);
    assert.equal((await apple(sub,email)).response.status,403);
    const envNames = ["APPLE_WEB_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"];
    const oldEnv = envNames.map(key => process.env[key]);
    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
    Object.assign(process.env, { APPLE_WEB_CLIENT_ID: "com.delipina.web", APPLE_TEAM_ID: "test-team",
      APPLE_KEY_ID: "test-key", APPLE_PRIVATE_KEY: ec.privateKey.export({ type: "pkcs8", format: "pem" }).toString() });
    const oldOrigin = process.env.APP_ORIGIN;
    // This test's trusted origin is HTTPS, matching Apple's production requirement.
    process.env.APP_ORIGIN = "https://delipina.test";
    try {
      const webOrigin = process.env.APP_ORIGIN;
      const begin = () => request(app).post("/api/auth/apple/challenge").set("Origin", webOrigin).send({ platform: "web" });
      const challenge = await begin();
      assert.equal(challenge.status, 200);
      assert.equal(challenge.body.clientId, "com.delipina.web");
      const webCookie = challenge.headers["set-cookie"][0].split(";")[0];
      const { nonce: webNonce, state } = challenge.body;
      const body = { nonce: webNonce, state, code: "valid-apple-code" };
      let exchanges = 0, revocations = 0, tokenNonce = webNonce;
      globalThis.fetch = (async (url, init) => {
        if (String(url) === "https://appleid.apple.com/auth/token") {
          exchanges++;
          const params = new URLSearchParams(String(init.body));
          assert.equal(params.get("client_id"), "com.delipina.web");
          assert.equal(params.get("redirect_uri"), "https://delipina.test/auth/apple/callback");
          assert.equal(params.get("code"), "valid-apple-code");
          const now = Math.floor(Date.now()/1000);
          const header = Buffer.from(JSON.stringify({alg:"RS256",kid:"apple-test"})).toString("base64url");
          const payload = Buffer.from(JSON.stringify({iss:"https://appleid.apple.com",aud:"com.delipina.web",sub:"web-"+sub,email:"web-"+email,email_verified:true,nonce:tokenNonce,iat:now,exp:now+600})).toString("base64url");
          const message=header+"."+payload;
          return new Response(JSON.stringify({access_token:"apple-delete-access-test",id_token:message+"."+sign("RSA-SHA256",Buffer.from(message),privateKey).toString("base64url")}));
        }
        if (String(url) === "https://appleid.apple.com/auth/revoke") {
          const params=new URLSearchParams(String(init.body));
          assert.equal(params.get("client_id"),"com.delipina.web");
          assert.equal(params.get("token"),"apple-delete-access-test");
          revocations++;
          return new Response("",{status:200});
        }
        return originalFetch(url, init);
      }) as typeof fetch;
      const finish = (cookie?: string, input=body) => {
        let r=request(app).post("/api/auth/apple").set("Origin",webOrigin);
        if(cookie) r=r.set("Cookie",cookie);
        return r.send(input);
      };
      assert.equal((await finish()).status,401);
      assert.equal((await finish(webCookie,{...body,state:"wrong"})).status,401);
      assert.equal(exchanges,0);
      const result=await finish(webCookie);
      assert.equal(result.status,200,JSON.stringify(result.body));
      assert.equal(result.body.role,"client");
      assert.equal((await finish(webCookie)).status,401);
      assert.equal(exchanges,1);
      const sessionCookie=result.headers["set-cookie"].find((x:string)=>x.startsWith("session=")).split(";")[0];
      const deleteChallenge=await request(app).post("/api/auth/apple/challenge").set("Origin",webOrigin).set("Cookie",sessionCookie).send({platform:"web"});
      tokenNonce=deleteChallenge.body.nonce;
      const deleteCookie=sessionCookie+"; "+deleteChallenge.headers["set-cookie"][0].split(";")[0];
      const deletion=await request(app).post("/api/auth/apple/delete").set("Origin",webOrigin).set("Cookie",deleteCookie).send({nonce:tokenNonce,state:deleteChallenge.body.state,code:"valid-apple-code",confirmation:"ELIMINAR"});
      assert.equal(deletion.status,200,JSON.stringify(deletion.body));
      assert.equal(revocations,1);
      assert.equal((await pool.query("SELECT active FROM users WHERE id=$1",[result.body.id])).rows[0].active,false);
      assert.equal((await pool.query("SELECT 1 FROM sessions WHERE user_id=$1",[result.body.id])).rowCount,0);
    } finally {
      process.env.APP_ORIGIN=oldOrigin;
      envNames.forEach((key,index) => { if(oldEnv[index]===undefined) delete process.env[key]; else process.env[key]=oldEnv[index]; });
    }
  } finally { globalThis.fetch=originalFetch; }
});

test("Eliminación propia exige confirmación, retira sesiones y conserva el plazo de 20 días", async () => {
  const id=randomUUID(), token="c".repeat(64), email=randomUUID()+"@self-delete.test";
  await pool.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Cuenta eliminación','client')",[id,email]);
  await pool.query("INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[token,id]);
  const call=(body:any,cookie=true) => {
    let r=request(app).post("/api/auth/account/delete").set("Origin",origin);
    if(cookie)r=r.set("Cookie","session="+token);
    return r.send(body);
  };
  assert.equal((await call({confirmation:"ELIMINAR"},false)).status,401);
  assert.equal((await call({confirmation:"no"})).status,400);
  const deleted=await call({confirmation:"ELIMINAR"});
  assert.equal(deleted.status,200,JSON.stringify(deleted.body));
  const user=(await pool.query("SELECT * FROM users WHERE id=$1",[id])).rows[0];
  assert.equal(user.active,false);
  assert.ok(user.deleted_at);
  assert.equal(user.purged_at,null);
  assert.equal((await pool.query("SELECT 1 FROM sessions WHERE user_id=$1",[id])).rowCount,0);
  assert.equal((await call({confirmation:"ELIMINAR"})).status,401);
  // Apple-linked accounts cannot avoid identity confirmation via the generic endpoint.
  const appleId=randomUUID(),appleToken="d".repeat(64);
  await pool.query("INSERT INTO users(id,email,name,role,apple_sub) VALUES($1,$2,'Apple eliminación','client',$3)",[appleId,randomUUID()+"@relay.test",randomUUID()]);
  await pool.query("INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[appleToken,appleId]);
  assert.equal((await request(app).post("/api/auth/account/delete").set("Origin",origin).set("Cookie","session="+appleToken).send({confirmation:"ELIMINAR"})).status,409);
  assert.equal((await pool.query("SELECT active FROM users WHERE id=$1",[appleId])).rows[0].active,true);
});

test("Demo: credencial propia, aislamiento real y operaciones sintéticas", async () => {
  process.env.REVIEW_DEMO_ENABLED = "true";
  process.env.REVIEW_DEMO_PASSWORD_SHA256 = (await import("node:crypto")).createHash("sha256").update("test-review-secret").digest("hex");
  const login = (password="test-review-secret", role="admin") => request(app).post("/api/auth/demo").set("Origin",origin).send({email:"revision@delipina.demo", password, role});
  const sentinel = randomUUID();
  await pool.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Dato privado de producción','admin')",[sentinel,sentinel+"@private.test"]);
  assert.equal((await login("wrong")).status,401);
  const result = await login();
  assert.equal(result.status,200,JSON.stringify(result.body));
  assert.equal(result.body.demo,true);
  const cookie = result.headers["set-cookie"][0].split(";")[0];
  assert.match(cookie,/^session=de10de10de10de10[a-f0-9]{48}$/);
  const call=(method,path,body?)=>request(app)[method]("/api"+path).set("Origin",origin).set("Cookie",cookie).send(body);
  const users=await call("get","/users");
  assert.equal(users.status,200,JSON.stringify(users.body));
  assert.equal(users.body.some(u=>u.id===sentinel),false);
  assert.equal(users.body.length,4);
  assert.equal((await pool.query("SELECT id FROM users WHERE email='admin@demo.invalid'")).rowCount,0);
  const orders=await call("get","/orders");
  assert.equal(orders.status,200,JSON.stringify(orders.body));
  assert.equal(orders.body.length,12);
  const settings=await call("get","/settings"); assert.equal(settings.status,200);
  assert.equal((await call("get","/products")).body.filter(p=>p.active).length,6);
  const pending=orders.body.find(o=>o.status==='pending');
  const confirmed=await call("post", "/orders/"+pending.id+"/action", {action:"confirm"});
  assert.equal(confirmed.status,200,JSON.stringify(confirmed.body));
  assert.equal((await pool.query("SELECT 1 FROM orders WHERE id=$1",[pending.id])).rowCount,0);
  assert.equal((await call("get","/orders")).body.find(o=>o.id===pending.id).status,"confirmed");
  assert.equal((await call("get","/maintenance/preview")).status,403);
  const { reviewContext }=await import("../dist-server/review-context.js");
  const { reviewDatabase }=await import("../dist-server/review-demo.js");
  await reviewContext.run(await reviewDatabase(),async()=>{
    await assert.rejects(pool.query('SELECT * FROM delipina.users'),/demostración/);
  });

  assert.equal((await call("get","/native-push/device")).status,403);
  assert.equal((await call("post","/push",{})).status,403);
  assert.equal((await call("get","/me")).body.demo,true);
  assert.equal((await pool.query("SELECT 1 FROM users WHERE id=$1",[sentinel])).rowCount,1);
  assert.equal((await request(app).get("/api/orders").set("Cookie","session="+cookie.slice(13))).status,401);
  process.env.REVIEW_DEMO_ENABLED="false";
  assert.equal((await call("get","/me")).status,401);
  delete process.env.REVIEW_DEMO_ENABLED;
  delete process.env.REVIEW_DEMO_PASSWORD_SHA256;
});

test('Ordenamiento server-side: todas las columnas, páginas estables, filtros y rechazo de campos arbitrarios', async()=>{
  const admin=randomUUID(),client=randomUUID(),token=randomUUID();
  await pool.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Ordenamiento admin','admin'),($3,$4,'Ordenamiento cliente','client')",[admin,admin+'@sort.test',client,client+'@sort.test']);
  await pool.query("INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[token,admin]);
  const get=(path:string)=>request(app).get('/api'+path).set('Cookie','session='+token);
  const orderIds=[];
  for(const amount of [9000,2000,2000,10000,500]) {
    const id=randomUUID();orderIds.push(id);
    await pool.query("INSERT INTO orders(id,client_id,window_start,window_end,total,created_at) VALUES($1,$2,'2030-01-01T12:00:00Z','2030-01-01T13:00:00Z',$3,'2026-01-01T12:00:00Z')",[id,client,amount]);
    await pool.query("INSERT INTO payments(id,client_id,receiver_id,method,amount,verified) VALUES($1,$2,$3,'nequi',$4,false)",[randomUUID(),client,admin,amount]);
  }
  const originalModules=(await get('/settings')).body.enabledModules;
  assert.equal((await request(app).put('/api/settings/modules').set('Origin',origin).set('Cookie','session='+token).send({enabledModules:{inventory:true}})).status,200);
  const tables=[
    {path:`/credit-accounts/${client}/orders`,keys:['id','window_start','status','total','balance','created_at'],filter:''},
    {path:'/payments',keys:['client_name','created_at','amount','method','status'],filter:`&clientId=${client}&pending=true`},
    {path:'/audit',keys:['created_at','actor_name','action','entity','status'],filter:''},
    {path:'/business-days',keys:['day','intake','closed_at','pending_settlements','order_count'],filter:''},
    {path:'/inventory/movements',keys:['occurred_on','kind','supplier','product_name','quantity','total_cost','balance_after','notes','actor'],filter:''},
  ];
  for(const table of tables) {
    for(const key of table.keys) {
      for(const direction of ['asc','desc']) {
        const query=`${table.path}?page=0&pageSize=100&sortBy=${key}&sortDirection=${direction}${table.filter}`;
        const response=await get(query);
        assert.equal(response.status,200,query+': '+JSON.stringify(response.body));
        const first=await get(query.replace('pageSize=100','pageSize=2'));
        const second=await get(query.replace('page=0&pageSize=100','page=1&pageSize=2'));
        assert.deepEqual([...first.body.rows,...second.body.rows].map(r=>r.id??r.day),response.body.rows.slice(0,4).map(r=>r.id??r.day),query);
        assert.equal(first.body.total,response.body.total);
        assert.equal(second.body.total,response.body.total);
      }
    }
    assert.equal((await get(`${table.path}?page=0&sortBy=not_a_column`)).status,400);
    assert.equal((await get(`${table.path}?page=0&sortDirection=invalid`)).status,400);
  }
  const ordered=await get(`/credit-accounts/${client}/orders?page=0&pageSize=100&sortBy=total&sortDirection=asc`);
  assert.deepEqual(ordered.body.rows.map(r=>Number(r.total)),[500,2000,2000,9000,10000]);
  const payments=await get(`/payments?page=0&pageSize=100&clientId=${client}&pending=true&sortBy=amount&sortDirection=desc`);
  assert.deepEqual(payments.body.rows.map(r=>Number(r.amount)),[10000,9000,2000,2000,500]);
  assert.ok(payments.body.rows.every(r=>r.client_id===client&&!r.verified));
  const clientToken=randomUUID();await pool.query("INSERT INTO sessions(token,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[clientToken,client]);
  assert.equal((await request(app).get(`/api/credit-accounts/${users.client.id}/orders?page=0&sortBy=total`).set('Cookie','session='+clientToken)).status,404);
  assert.equal((await request(app).get('/api/audit?page=0&sortBy=action').set('Cookie','session='+clientToken)).status,403);
  assert.equal((await request(app).put('/api/settings/modules').set('Origin',origin).set('Cookie','session='+token).send({enabledModules:originalModules})).status,200);
});
