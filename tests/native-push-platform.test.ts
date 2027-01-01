import { test } from "node:test";
import assert from "node:assert/strict";
import { nativeMessage } from "../server/native-push.js";
test("Anuncios push conservan su vencimiento en Android y APNs", () => {
  const expires = Date.now() + 60000;
  const data = {id:'announcement',module:'announcements',title:'Anuncio',body:'Comunicado',expiresAt:String(expires)};
  const android = nativeMessage('token',data) as any;
  assert.ok(Number(android.android.ttl.replace('s','')) <= 60);
  assert.ok(Number(android.android.ttl.replace('s','')) >= 58);
  const ios = nativeMessage('token',data,'ios') as any;
  assert.equal(ios.apns.headers['apns-expiration'],String(Math.floor(expires/1000)));
});
test("FCM mantiene Android data y envía alerta APNs con cliente, horario y agrupación estable", () => {
  const data = {
    id: "notice",
    title: "Pedido",
    body: "Cliente · 07:00 – 15:00",
    statusLabel: "Confirmado",
    module: "orders",
    canRespond: "false",
  };
  const android: any = nativeMessage("token", data);
  assert.equal(android.android.priority, "high");
  assert.equal(android.apns, undefined);
  assert.equal(android.notification, undefined);
  const ios: any = nativeMessage("token", data, "ios", 3);
  assert.equal(ios.android, undefined);
  assert.equal(ios.apns.headers["apns-collapse-id"], "notice");
  assert.equal(ios.apns.headers["apns-push-type"], "alert");
  assert.equal(ios.apns.payload.aps.alert.body, data.body);
  assert.equal(ios.apns.payload.aps.badge, 3);
  assert.equal(ios.apns.payload.aps.category, "ORDER_UPDATE");
  assert.equal(
    (nativeMessage("t", { ...data, canRespond: "true" }, "ios") as any).apns
      .payload.aps.category,
    "ORDER_PENDING",
  );
});
