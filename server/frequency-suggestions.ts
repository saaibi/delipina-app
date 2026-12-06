import {
  cartSignature,
  colombianDay,
  detectFrequency,
  proposedNextDay,
} from "../shared/frequency-pattern.js";
import { customerId, isCustomer, hasModule } from "./access.js";
import { fail } from "./db.js";
import { isModuleEnabled } from "../shared/modules.js";
export async function equivalentSchedule(
  c: any,
  clientId: string,
  branchId: string,
  items: any[],
) {
  const signature = cartSignature(items);
  const schedules = (
    await c.query(
      "SELECT id,body FROM order_schedules WHERE client_id=$1 AND active AND body->>'branchId'=$2",
      [clientId, branchId],
    )
  ).rows;
  return schedules.find((s) => cartSignature(s.body.items) === signature);
}
export async function suggestionCandidate(c: any, u: any, input: any) {
  if (!isCustomer(u) && !hasModule(u, "orders"))
    fail(403, "Sin permiso para programar pedidos");
  let candidate = input;
  if (input.orderId) {
    const order = (
      await c.query("SELECT * FROM orders WHERE id=$1", [input.orderId])
    ).rows[0];
    if (!order || (isCustomer(u) && customerId(u) !== order.client_id))
      fail(404, "Pedido no disponible");
    const items = (
      await c.query(
        'SELECT product_id AS "productId",quantity FROM items WHERE order_id=$1',
        [order.id],
      )
    ).rows;
    candidate = {
      clientId: order.client_id,
      branchId: order.branch_id,
      start: order.window_start,
      items,
      orderId: order.id,
    };
  }
  const clientId = isCustomer(u) ? customerId(u) : candidate.clientId;
  if (isCustomer(u) && candidate.clientId && candidate.clientId !== clientId)
    fail(403, "Cliente no autorizado");
  if (
    !Array.isArray(candidate.items) ||
    candidate.items.length > 100 ||
    !candidate.items.length ||
    !cartSignature(candidate.items) ||
    !colombianDay(candidate.start)
  )
    fail(400, "Completa sucursal, fecha y productos");
  if (
    !(
      await c.query(
        "SELECT 1 FROM branches WHERE id=$1 AND client_id=$2 AND deleted_at IS NULL",
        [candidate.branchId, clientId],
      )
    ).rowCount
  )
    fail(404, "Sucursal no disponible");
  return { ...candidate, clientId };
}
export async function frequencySuggestion(c: any, candidate: any) {
  const cfg = (await c.query("SELECT data FROM settings WHERE id=1")).rows[0]
    .data;
  if (!isModuleEnabled(cfg, "recurrences")) return { suggestion: null };
  if (
    await equivalentSchedule(
      c,
      candidate.clientId,
      candidate.branchId,
      candidate.items,
    )
  )
    return { suggestion: null, alreadyScheduled: true };
  const history = (
    await c.query(
      `SELECT o.id,to_char(o.window_start AT TIME ZONE 'America/Bogota','YYYY-MM-DD') AS day,json_agg(json_build_object('productId',i.product_id,'quantity',i.quantity) ORDER BY i.product_id) items FROM orders o JOIN items i ON i.order_id=o.id WHERE o.client_id=$1 AND o.branch_id=$2 AND o.status NOT IN ('pending','cancelled','rejected') AND o.window_start>=$3::timestamptz-interval '90 days' AND o.window_start>=(now()-interval '90 days') AND o.window_start<$3::timestamptz AND NOT EXISTS(SELECT 1 FROM schedule_runs sr WHERE sr.order_id=o.id) AND NOT EXISTS(SELECT 1 FROM audit a WHERE a.order_id=o.id AND a.action='created' AND a.details->>'source'='recurrence') AND NOT EXISTS(SELECT 1 FROM order_schedules s WHERE s.source_order_id=o.id) GROUP BY o.id ORDER BY o.window_start DESC LIMIT 500`,
      [candidate.clientId, candidate.branchId, candidate.start],
    )
  ).rows;
  const matching = history.filter(
    (o) => cartSignature(o.items) === cartSignature(candidate.items),
  );
  const day = colombianDay(candidate.start),
    detected = detectFrequency(
      matching.map((o) => o.day),
      day,
    );
  if (!detected) return { suggestion: null };
  return {
    suggestion: {
      ...detected,
      enabled: true,
      endDay: "",
      nextDay: proposedNextDay(day, detected),
      evidence: `${detected.evidenceCount} pedidos iguales, cada ${detected.intervalDaysObserved} día(s)`,
      baseDay: day,
    },
  };
}
