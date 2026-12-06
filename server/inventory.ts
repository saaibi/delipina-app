import { fail } from "./db.js";
import { randomUUID } from "node:crypto";
import { isModuleEnabled } from "../shared/modules.js";
export async function removeLotStock(c: any, amount: number, stockUnit = "kg") {
  const lots = (
    await c.query(
      "SELECT * FROM inventory_lots WHERE remaining_kg>0 AND stock_unit=$1 ORDER BY received_on,created_at,id FOR UPDATE",
      [stockUnit],
    )
  ).rows;
  let rest = amount;
  for (const lot of lots) {
    const take = Math.min(rest, Number(lot.remaining_kg));
    if (take > 0)
      await c.query(
        "UPDATE inventory_lots SET remaining_kg=remaining_kg-$2 WHERE id=$1",
        [lot.id, take],
      );
    rest = Math.round((rest - take) * 1000) / 1000;
    if (rest <= 0) break;
  }
  if (rest > 0)
    fail(409, "No hay suficientes kilos disponibles en los ingresos");
}
async function applyOrderInventory(c: any, order: any, actor: string) {
  const cfg = (await c.query("SELECT data FROM settings WHERE id=1")).rows[0]
    .data;
  if (!isModuleEnabled(cfg, "inventory")) return;
  await consumeCatalogStock(c, order, actor);
  if (
    (
      await c.query(
        "SELECT order_id FROM inventory_order_effects WHERE order_id=$1",
        [order.id],
      )
    ).rowCount
  )
    return;
  const lines = (
    await c.query(
      `SELECT i.name,i.quantity,i.product_id,g.has_loss,p.unit FROM items i JOIN products p ON p.id=i.product_id LEFT JOIN catalog_products g ON g.id=p.catalog_product_id WHERE i.order_id=$1 AND ((g.has_loss AND EXISTS(SELECT 1 FROM inventory_rules r WHERE r.product_id=i.product_id AND r.active) AND NOT EXISTS(SELECT 1 FROM inventory_stock s WHERE s.catalog_product_id=g.id AND s.unit<>'kg')) OR EXISTS(SELECT 1 FROM inventory_stock s WHERE s.unit='kg' AND s.catalog_product_id=g.id) OR lower(g.name) IN ('piña','pina') OR (g.has_loss AND EXISTS(SELECT 1 FROM inventory_lots l WHERE l.stock_unit='kg' AND l.remaining_kg>0 AND l.yields @> jsonb_build_array(jsonb_build_object('product_id',i.product_id::text)))))`,
      [order.id],
    )
  ).rows;
  if (!lines.length) return;
  const stock = Number(
    (
      await c.query(
        "SELECT quantity FROM inventory_stock WHERE unit='kg' FOR UPDATE",
      )
    ).rows[0].quantity,
  );
  const lots = (
    await c.query(
      "SELECT * FROM inventory_lots WHERE remaining_kg>0 AND stock_unit='kg' ORDER BY received_on,created_at,id FOR UPDATE",
    )
  ).rows.map((l) => ({ ...l, remaining: Number(l.remaining_kg) }));
  const details: any[] = [];
  let total = 0;
  for (const line of lines) {
    let remaining = Number(line.quantity);
    for (const lot of lots) {
      if (lot.remaining <= 0) continue;
      const rule = lot.yields.find((r) => r.product_id === line.product_id);
      if (line.has_loss && !rule)
        fail(
          409,
          `Falta rendimiento para ${line.name} con piña ${{ en_punto: "en punto", verde: "verde", madura: "madura" }[lot.maturity]}; edita los rendimientos de ese ingreso.`,
        );
      const ratio = line.has_loss
          ? Number(rule.raw_kg) / Number(rule.output_quantity)
          : { kg: 1, libra: 0.5, lb: 0.5, arroba: 12.5 }[
              line.unit.toLowerCase()
            ] || 1,
        needed = Math.ceil(remaining * ratio * 1000 - 1e-8) / 1000,
        take = Math.min(lot.remaining, needed);
      remaining = Math.max(0, remaining - take / ratio);
      lot.remaining = Math.round((lot.remaining - take) * 1000) / 1000;
      total += take;
      details.push({
        productId: line.product_id,
        name: line.name,
        lotId: lot.id,
        maturity: lot.maturity,
        rawKg: take,
        ratio,
      });
      if (remaining < 1e-9) break;
    }
    if (remaining > 1e-9)
      fail(
        409,
        `Piña entera insuficiente para ${line.name}. Registra la compra o revisa el rendimiento.`,
      );
  }
  total = Math.round(total * 1000) / 1000;
  if (total > stock) fail(409, "Existencias insuficientes");
  for (const lot of lots)
    await c.query("UPDATE inventory_lots SET remaining_kg=$2 WHERE id=$1", [
      lot.id,
      lot.remaining,
    ]);
  const balance = Math.round((stock - total) * 1000) / 1000;
  await c.query("UPDATE inventory_stock SET quantity=$1 WHERE unit='kg'", [
    balance,
  ]);
  await c.query(
    "INSERT INTO inventory_order_effects(order_id,raw_kg,details) VALUES($1,$2,$3)",
    [order.id, total, JSON.stringify(details)],
  );
  await c.query(
    "INSERT INTO inventory_movements(id,kind,unit,quantity,occurred_on,notes,actor_id,balance_after,order_id) VALUES($1,'order','kg',$2,(now() AT TIME ZONE 'America/Bogota')::date,'Consumo estimado al aceptar pedido, según ingreso y madurez',$3,$4,$5)",
    [randomUUID(), -total, actor, balance, order.id],
  );
}
export async function refundOrderInventory(c: any, order: any, actor: string) {
  if (order.status !== "confirmed") return;
  await refundCatalogStock(c, order, actor);
  const effect = (
    await c.query(
      "SELECT * FROM inventory_order_effects WHERE order_id=$1 FOR UPDATE",
      [order.id],
    )
  ).rows[0];
  if (!effect || effect.refunded) return;
  await c.query(
    "SELECT quantity FROM inventory_stock WHERE unit='kg' FOR UPDATE",
  );
  for (const line of effect.details)
    await c.query(
      "UPDATE inventory_lots SET remaining_kg=remaining_kg+$2 WHERE id=$1",
      [line.lotId, line.rawKg],
    );
  const balance = Number(
    (
      await c.query(
        "UPDATE inventory_stock SET quantity=quantity+$1 WHERE unit='kg' RETURNING quantity",
        [effect.raw_kg],
      )
    ).rows[0].quantity,
  );
  await c.query(
    "UPDATE inventory_order_effects SET refunded=true WHERE order_id=$1",
    [order.id],
  );
  await c.query(
    "INSERT INTO inventory_movements(id,kind,unit,quantity,occurred_on,notes,actor_id,balance_after,order_id) VALUES($1,'reversal','kg',$2,(now() AT TIME ZONE 'America/Bogota')::date,'Reposición por cancelación antes de preparar',$3,$4,$5)",
    [randomUUID(), effect.raw_kg, actor, balance, order.id],
  );
}

export async function consumeOrderInventory(c: any, order: any, actor: string) {
  await c.query("SAVEPOINT inventory_apply");
  try {
    await applyOrderInventory(c, order, actor);
    await c.query("DELETE FROM inventory_pending WHERE order_id=$1", [
      order.id,
    ]);
    await c.query("RELEASE SAVEPOINT inventory_apply");
  } catch (e) {
    await c.query("ROLLBACK TO SAVEPOINT inventory_apply");
    await c.query("RELEASE SAVEPOINT inventory_apply");
    if (e.status !== 409) throw e;
    await c.query(
      "INSERT INTO inventory_pending(order_id,reason,actor_id) VALUES($1,$2,$3) ON CONFLICT(order_id) DO UPDATE SET reason=excluded.reason",
      [order.id, e.message, actor],
    );
  }
}

async function consumeCatalogStock(c: any, order: any, actor: string) {
  const lines = (
    await c.query(
      `SELECT i.product_id,i.quantity,i.name,s.unit stock_unit,s.catalog_product_id,g.has_loss,s.measurement_unit,e.unit equivalent_unit,e.kg_per_unit FROM items i JOIN products p ON p.id=i.product_id LEFT JOIN catalog_products g ON g.id=p.catalog_product_id JOIN inventory_stock s ON (s.catalog_product_id=p.catalog_product_id AND s.unit<>'kg') OR (s.product_id=i.product_id AND NOT EXISTS(SELECT 1 FROM inventory_stock grouped WHERE grouped.catalog_product_id=p.catalog_product_id)) LEFT JOIN inventory_equivalences e ON e.product_id=i.product_id WHERE i.order_id=$1 ORDER BY s.unit,i.product_id FOR UPDATE OF s`,
      [order.id],
    )
  ).rows;
  for (const line of lines) {
    if (
      (
        await c.query(
          "SELECT 1 FROM inventory_product_effects WHERE order_id=$1 AND product_id=$2",
          [order.id, line.product_id],
        )
      ).rowCount
    )
      continue;
    const originalUnit = line.name.match(/\(([^()]*)\)$/)?.[1];
    const normalizeUnit = (value: string) =>
      ({ lb: "libra", pack: "empaque" })[value?.toLowerCase()] ||
      value?.toLowerCase();
    let factor = 1;
    if (line.catalog_product_id) {
      factor =
        { kg: 1, libra: 0.5, arroba: 12.5 }[normalizeUnit(originalUnit)] ||
        (normalizeUnit(line.equivalent_unit) === normalizeUnit(originalUnit)
          ? Number(line.kg_per_unit)
          : 0);
      if (!factor)
        fail(
          409,
          `Configura en inventario cuántos kilos contiene ${line.name}; el pedido conserva su estado`,
        );
    } else if (
      normalizeUnit(originalUnit) !== normalizeUnit(line.measurement_unit)
    )
      fail(409, `La unidad de ${line.name} cambió; revisa su inventario`);
    let quantity =
      Math.ceil(Number(line.quantity) * factor * 1000 - 1e-8) / 1000;
    const available = Number(
      (
        await c.query(
          "SELECT quantity FROM inventory_stock WHERE unit=$1 FOR UPDATE",
          [line.stock_unit],
        )
      ).rows[0].quantity,
    );
    if (!line.has_loss && quantity > available)
      fail(
        409,
        `Existencias insuficientes de ${line.name} (${line.measurement_unit}); registra la compra o revisa el conteo.`,
      );
    const lots = (
      await c.query(
        "SELECT * FROM inventory_lots WHERE stock_unit=$1 AND remaining_kg>0 ORDER BY received_on,created_at,id FOR UPDATE",
        [line.stock_unit],
      )
    ).rows;
    let remaining = line.has_loss ? Number(line.quantity) : quantity;
    if (line.has_loss) quantity = 0;
    const details = [];
    for (const lot of lots) {
      const rule = line.has_loss
        ? lot.yields.find((r) => r.product_id === line.product_id)
        : null;
      if (line.has_loss && !rule)
        fail(
          409,
          `Falta configurar la merma de ${line.name} para la madurez del ingreso`,
        );
      const ratio = line.has_loss
        ? Number(rule.raw_kg) / Number(rule.output_quantity)
        : 1;
      const take = Math.min(
        Math.ceil(remaining * ratio * 1000 - 1e-8) / 1000,
        Number(lot.remaining_kg),
      );
      if (take > 0) {
        await c.query(
          "UPDATE inventory_lots SET remaining_kg=remaining_kg-$2 WHERE id=$1",
          [lot.id, take],
        );
        details.push({ lotId: lot.id, quantity: take });
        remaining = Math.max(
          0,
          Math.round((remaining - take / ratio) * 1e9) / 1e9,
        );
        if (line.has_loss)
          quantity = Math.round((quantity + take) * 1000) / 1000;
      }
      if (!remaining) break;
    }
    if (remaining > 0 || quantity > available)
      fail(409, `Revisa los ingresos de ${line.name}`);
    const balance = Math.round((available - quantity) * 1000) / 1000;
    await c.query("UPDATE inventory_stock SET quantity=$2 WHERE unit=$1", [
      line.stock_unit,
      balance,
    ]);
    await c.query(
      "INSERT INTO inventory_product_effects(order_id,product_id,quantity,details,stock_unit) VALUES($1,$2,$3,$4,$5)",
      [
        order.id,
        line.product_id,
        quantity,
        JSON.stringify(details),
        line.stock_unit,
      ],
    );
    await c.query(
      "INSERT INTO inventory_movements(id,kind,unit,quantity,occurred_on,notes,actor_id,balance_after,order_id) VALUES($1,'order',$2,$3,(now() AT TIME ZONE 'America/Bogota')::date,'Consumo al aceptar pedido',$4,$5,$6)",
      [randomUUID(), line.stock_unit, -quantity, actor, balance, order.id],
    );
  }
}
async function refundCatalogStock(c: any, order: any, actor: string) {
  const effects = (
    await c.query(
      "SELECT e.*,s.unit stock_unit FROM inventory_product_effects e JOIN inventory_stock s ON s.unit=COALESCE(e.stock_unit,'product:'||e.product_id::text) WHERE e.order_id=$1 AND NOT e.refunded ORDER BY s.unit FOR UPDATE OF s,e",
      [order.id],
    )
  ).rows;
  for (const e of effects) {
    for (const detail of e.details)
      await c.query(
        "UPDATE inventory_lots SET remaining_kg=remaining_kg+$2 WHERE id=$1",
        [detail.lotId, detail.quantity],
      );
    const balance = (
      await c.query(
        "UPDATE inventory_stock SET quantity=quantity+$2 WHERE unit=$1 RETURNING quantity",
        [e.stock_unit, e.quantity],
      )
    ).rows[0].quantity;
    await c.query(
      "UPDATE inventory_product_effects SET refunded=true WHERE order_id=$1 AND product_id=$2",
      [order.id, e.product_id],
    );
    await c.query(
      "INSERT INTO inventory_movements(id,kind,unit,quantity,occurred_on,notes,actor_id,balance_after,order_id) VALUES($1,'reversal',$2,$3,(now() AT TIME ZONE 'America/Bogota')::date,'Reposición por cancelación antes de preparar',$4,$5,$6)",
      [randomUUID(), e.stock_unit, e.quantity, actor, balance, order.id],
    );
  }
}
