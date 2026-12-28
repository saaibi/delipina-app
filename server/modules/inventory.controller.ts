import { tableOrder } from "../table-sort.js";
import { removeLotStock, consumeOrderInventory } from "../inventory.js";
import { Controller, Get, Post, Put, Req, HttpCode } from "@nestjs/common";
import { randomUUID, createHash } from "node:crypto";
import { pool, tx, fail } from "../db.js";
import { auth, broadcast, text, cents } from "../domain.js";
import { businessDate } from "../business-day.js";
const unitFactors = { kg: 1, lb: 0.5, libra: 0.5, arroba: 12.5, unidad: 1 };
@Controller("api/inventory")
export class InventoryController {
  @Get() @HttpCode(200) async summary(@Req() req: any) {
    auth(req, ["admin"]);
    const stock = (
      await pool.query(
        "SELECT * FROM inventory_stock WHERE unit='kg' ORDER BY unit",
      )
    ).rows;
    const suppliers = (
      await pool.query("SELECT id,name FROM inventory_suppliers ORDER BY name")
    ).rows;
    const purchases = (
      await pool.query(
        "SELECT COALESCE(sum(total_cost),0) AS cost,count(*)::int count FROM inventory_movements WHERE kind='purchase'",
      )
    ).rows[0];
    const rules = (
      await pool.query(
        "SELECT r.*,p.catalog_product_id,p.name,p.presentation,p.unit,g.name AS product_name,g.has_loss FROM inventory_rules r JOIN products p ON p.id=r.product_id LEFT JOIN catalog_products g ON g.id=p.catalog_product_id ORDER BY p.name,p.presentation,p.unit",
      )
    ).rows;
    const products = (
      await pool.query(
        "SELECT p.id,p.catalog_product_id,p.name,p.presentation,p.unit,p.allows_fraction,g.name AS product_name,g.has_loss,EXISTS(SELECT 1 FROM inventory_stock s WHERE (s.product_id=p.id AND s.quantity>0) OR (s.catalog_product_id=p.catalog_product_id AND s.unit<>'kg')) stock_tracked FROM products p LEFT JOIN catalog_products g ON g.id=p.catalog_product_id WHERE p.active ORDER BY g.name,p.name,p.unit",
      )
    ).rows;
    const lots = (
      await pool.query(
        "SELECT l.*,m.original_quantity,m.notes,s.name supplier FROM inventory_lots l JOIN inventory_movements m ON m.id=l.id LEFT JOIN inventory_suppliers s ON s.id=m.supplier_id WHERE l.remaining_kg>0 AND l.stock_unit='kg' ORDER BY l.received_on,l.created_at,l.id",
      )
    ).rows;
    const pending = (
      await pool.query(
        "SELECT p.*,u.name client_name,o.window_start,o.status FROM inventory_pending p JOIN orders o ON o.id=p.order_id JOIN users u ON u.id=o.client_id WHERE o.status<>'cancelled' ORDER BY p.created_at",
      )
    ).rows;
    return {
      catalogGroups: (
        await pool.query(
          `SELECT g.id,g.name,g.has_loss,'kg' measurement_unit,COALESCE(s.quantity,0) quantity,(s.unit IS NOT NULL) tracked,(s.unit='kg' OR lower(g.name) IN ('piña','pina')) raw FROM catalog_products g LEFT JOIN inventory_stock s ON s.catalog_product_id=g.id OR (s.unit='kg' AND s.catalog_product_id IS NULL AND lower(g.name) IN ('piña','pina')) WHERE g.active ORDER BY g.name`,
        )
      ).rows,
      equivalences: (await pool.query("SELECT * FROM inventory_equivalences"))
        .rows,
      legacyStock: (
        await pool.query(
          "SELECT s.*,p.name,g.name product_name FROM inventory_stock s JOIN products p ON p.id=s.product_id LEFT JOIN catalog_products g ON g.id=p.catalog_product_id WHERE s.quantity>0",
        )
      ).rows,
      catalogStock: (
        await pool.query(
          `SELECT p.id product_id,p.name,p.presentation,COALESCE(s.measurement_unit,p.unit) measurement_unit,g.name product_name,COALESCE(s.quantity,0) quantity,(s.product_id IS NOT NULL) tracked FROM products p LEFT JOIN catalog_products g ON g.id=p.catalog_product_id LEFT JOIN inventory_stock s ON s.product_id=p.id WHERE p.active ORDER BY g.name,p.name,p.unit`,
        )
      ).rows,
      stock: stock.length ? stock : [{ unit: "kg", quantity: 0 }],
      suppliers,
      purchases,
      rules,
      products,
      lots,
      pending,
    };
  }
  @Get("movements") @HttpCode(200) async movements(@Req() req: any) {
    auth(req, ["admin"]);
    const page = Number(req.query.page || 0),
      size = Number(req.query.pageSize || 10);
    if (
      !Number.isInteger(page) ||
      page < 0 ||
      page > 1000000 ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > 100
    )
      fail(400, "Paginación inválida");
    const supplier = req.query.supplierId || null,
      kind = req.query.kind || null,
      product = req.query.productId || null;
    if (product && !/^[0-9a-f-]{36}$/i.test(product))
      fail(400, "Producto inválido");
    if (supplier && !/^[0-9a-f-]{36}$/i.test(supplier))
      fail(400, "Proveedor inválido");
    if (
      kind &&
      ![
        "purchase",
        "consumption",
        "waste",
        "adjustment",
        "order",
        "reversal",
      ].includes(kind)
    )
      fail(400, "Tipo inválido");
    const where =
      "($1::uuid IS NULL OR m.supplier_id=$1) AND ($2::text IS NULL OR m.kind=$2) AND ($5::text IS NULL OR m.unit='product:'||$5 OR m.unit='catalog:'||$5 OR st.catalog_product_id::text=$5)";
    const order = tableOrder(
      req.query,
      {
        occurred_on: "m.occurred_on",
        kind: "CASE m.kind WHEN 'purchase' THEN 'Compra' WHEN 'consumption' THEN 'Salida manual' WHEN 'waste' THEN 'Merma' WHEN 'adjustment' THEN 'Ajuste por conteo' WHEN 'order' THEN 'Pedido aceptado' ELSE 'Reposición por cancelación' END",
        supplier: "s.name",
        product_name: "COALESCE(cg.name,COALESCE(g.name||' · ','')||p.name)",
        quantity: "m.quantity",
        total_cost: "m.total_cost",
        balance_after: "m.balance_after",
        notes: "m.notes",
        actor: "a.name",
      },
      "occurred_on",
      "desc",
      "m.created_at DESC,m.id ASC",
    );
    const rows = (
      await pool.query(
        `SELECT m.*,s.name supplier,a.name actor,st.measurement_unit,COALESCE(cg.name,COALESCE(g.name||' · ','')||p.name) product_name FROM inventory_movements m JOIN inventory_stock st ON st.unit=m.unit LEFT JOIN catalog_products cg ON cg.id=st.catalog_product_id LEFT JOIN products p ON p.id=st.product_id LEFT JOIN catalog_products g ON g.id=p.catalog_product_id LEFT JOIN inventory_suppliers s ON s.id=m.supplier_id JOIN users a ON a.id=m.actor_id WHERE ${where} ORDER BY ${order} LIMIT $3 OFFSET $4`,
        [supplier, kind, size, page * size, product],
      )
    ).rows;
    const total = Number(
      (
        await pool.query(
          `SELECT count(*) n FROM inventory_movements m JOIN inventory_stock st ON st.unit=m.unit WHERE ${where.replaceAll("$5", "$3")}`,
          [supplier, kind, product],
        )
      ).rows[0].n,
    );
    return { rows, total, page, pageSize: size };
  }
  @Put("rules") @HttpCode(200) async rule(@Req() req: any) {
    auth(req, ["admin"]);
    const b = { ...req.body };
    if (b.lossKgPerKg !== undefined) {
      const product = (
        await pool.query("SELECT unit FROM products WHERE id=$1", [b.productId])
      ).rows[0];
      const factor = unitFactors[product?.unit?.toLowerCase()];
      const loss = Number(b.lossKgPerKg);
      if (
        !factor ||
        !["kg", "libra", "lb", "arroba"].includes(
          product?.unit?.toLowerCase(),
        ) ||
        !Number.isFinite(loss) ||
        loss < 0 ||
        loss >= 1
      )
        fail(
          400,
          "La merma debe estar entre 0 y menos de 1 kg por kilo recibido",
        );
      b.rawUnit = "kg";
      b.rawQuantity = 1;
      b.outputQuantity = (1 - loss) / factor;
    }
    if (
      !["en_punto", "verde", "madura"].includes(b.maturity) ||
      b.rawUnit !== "kg" ||
      !Number.isFinite(Number(b.rawQuantity)) ||
      Number(b.rawQuantity) <= 0 ||
      Number(b.rawQuantity) > 1e9 ||
      !Number.isFinite(Number(b.outputQuantity)) ||
      Number(b.outputQuantity) <= 0 ||
      Number(b.outputQuantity) > 1e9 ||
      typeof b.active !== "boolean"
    )
      fail(400, "Rendimiento inválido");
    await tx(async (c) => {
      const p = (
        await c.query(
          "SELECT p.id,p.unit,p.presentation,p.catalog_product_id,g.has_loss FROM products p LEFT JOIN catalog_products g ON g.id=p.catalog_product_id WHERE p.id=$1 FOR UPDATE OF p",
          [b.productId],
        )
      ).rows[0];
      if (!p) fail(404, "Presentación no disponible");
      if (!p.has_loss)
        fail(
          409,
          "Activa «Este producto tiene merma» en el catálogo antes de configurar su merma",
        );
      if (
        (
          await c.query(
            "SELECT 1 FROM inventory_stock WHERE (product_id=$1 AND quantity>0) OR (catalog_product_id=$2 AND unit<>'kg' AND NOT $3::boolean)",
            [p.id, p.catalog_product_id, p.has_loss],
          )
        ).rowCount
      )
        fail(
          409,
          "Esta presentación ya tiene inventario directo; no puede descontar también piña entera",
        );
      if (
        b.active &&
        !["kg", "libra", "arroba", "lb"].includes(p.unit.toLowerCase())
      )
        fail(
          400,
          "Configura el rendimiento en una presentación de peso (kg, libra o arroba)",
        );
      const variants =
        b.lossKgPerKg !== undefined && p.catalog_product_id
          ? (
              await c.query(
                "SELECT id,unit FROM products WHERE catalog_product_id=$1 AND presentation=$2 ORDER BY id",
                [p.catalog_product_id, p.presentation],
              )
            ).rows.filter((v) =>
              ["kg", "lb", "libra", "arroba"].includes(v.unit.toLowerCase()),
            )
          : [p];
      for (const variant of variants)
        await c.query(
          "INSERT INTO inventory_rules(product_id,maturity,raw_kg,output_quantity,active) VALUES($1,$2,$3,$4,$5) ON CONFLICT(product_id,maturity) DO UPDATE SET raw_kg=excluded.raw_kg,output_quantity=excluded.output_quantity,active=excluded.active",
          [
            variant.id,
            b.maturity,
            Number(b.rawQuantity),
            b.lossKgPerKg !== undefined
              ? (1 - Number(b.lossKgPerKg)) /
                unitFactors[variant.unit.toLowerCase()]
              : Number(b.outputQuantity),
            b.active,
          ],
        );
    });
    await broadcast();
    return { ok: true };
  }
  @Put("equivalences") @HttpCode(200) async equivalence(@Req() req: any) {
    auth(req, ["admin"]);
    const amount = Number(req.body.kgPerUnit);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e6)
      fail(400, "Indica kilos por unidad mayores que cero");
    const p = (
      await pool.query("SELECT id,unit FROM products WHERE id=$1 AND active", [
        req.body.productId,
      ])
    ).rows[0];
    if (!p) fail(404, "Presentación no disponible");
    await pool.query(
      "INSERT INTO inventory_equivalences(product_id,unit,kg_per_unit) VALUES($1,$2,$3) ON CONFLICT(product_id) DO UPDATE SET unit=excluded.unit,kg_per_unit=excluded.kg_per_unit",
      [p.id, p.unit, amount],
    );
    await broadcast();
    return { ok: true };
  }
  @Put("lots/:id") @HttpCode(200) async lot(@Req() req: any) {
    auth(req, ["admin"]);
    const b = req.body;
    if (
      !["en_punto", "verde", "madura"].includes(b.maturity) ||
      !Array.isArray(b.yields) ||
      b.yields.length > 500 ||
      new Set(b.yields.map((r) => r.productId)).size !== b.yields.length
    )
      fail(400, "Rendimientos inválidos");
    await tx(async (c) => {
      await c.query(
        "SELECT quantity FROM inventory_stock WHERE unit='kg' FOR UPDATE",
      );
      const lot = (
        await c.query("SELECT * FROM inventory_lots WHERE id=$1 FOR UPDATE", [
          req.params.id,
        ])
      ).rows[0];
      if (!lot || lot.stock_unit !== "kg" || Number(lot.remaining_kg) <= 0)
        fail(409, "La compra ya no tiene existencias");
      const yields = [];
      for (const r of b.yields) {
        if (
          !(
            await c.query(
              "SELECT id FROM products WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM inventory_stock WHERE product_id=$1)",
              [r.productId],
            )
          ).rowCount ||
          !Number.isFinite(Number(r.rawQuantity)) ||
          Number(r.rawQuantity) <= 0 ||
          Number(r.rawQuantity) > 1e9 ||
          !Number.isFinite(Number(r.outputQuantity)) ||
          Number(r.outputQuantity) <= 0 ||
          Number(r.outputQuantity) > 1e9
        )
          fail(400, "Rendimiento inválido");
        yields.push({
          product_id: r.productId,
          raw_kg: Number(r.rawQuantity),
          output_quantity: Number(r.outputQuantity),
        });
      }
      await c.query(
        "UPDATE inventory_lots SET yields=$2,maturity=$3 WHERE id=$1",
        [lot.id, JSON.stringify(yields), b.maturity],
      );
    });
    await broadcast();
    return { ok: true };
  }
  @Post("reconcile") @HttpCode(200) async reconcile(@Req() req: any) {
    const u = auth(req, ["admin"]);
    await tx(async (c) => {
      const p = (
        await c.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [
          req.body.orderId,
        ])
      ).rows[0];
      if (!p || ["pending", "cancelled"].includes(p.status))
        fail(409, "Pedido no disponible para conciliar");
      await consumeOrderInventory(c, p, u.id);
    });
    await broadcast();
    return { ok: true };
  }
  @Post("movements") @HttpCode(200) async move(@Req() req: any) {
    const user = auth(req, ["admin"]),
      b = req.body,
      key = req.get("Idempotency-Key");
    if (!key || key.length > 160) fail(400, "Falta clave de registro");
    const hash = createHash("sha256").update(JSON.stringify(b)).digest("hex");
    const result = await tx(async (c) => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        user.id + key,
      ]);
      const prev = (
        await c.query("SELECT * FROM idempotency WHERE user_id=$1 AND key=$2", [
          user.id,
          key,
        ])
      ).rows[0];
      if (prev) {
        if (prev.request_hash !== hash) fail(409, "Clave reutilizada");
        return prev.response;
      }
      let catalogGroup: any = null;
      if (b.catalogProductId) {
        catalogGroup = (
          await c.query(
            "SELECT g.*,s.unit stock_unit FROM catalog_products g LEFT JOIN inventory_stock s ON s.catalog_product_id=g.id WHERE g.id=$1 AND g.active FOR UPDATE OF g",
            [b.catalogProductId],
          )
        ).rows[0];
        if (!catalogGroup) fail(404, "Producto de catálogo no disponible");
        catalogGroup.raw =
          catalogGroup.stock_unit === "kg" ||
          ["piña", "pina"].includes(catalogGroup.name.toLowerCase());
        if (
          !catalogGroup.raw &&
          !catalogGroup.has_loss &&
          (
            await c.query(
              "SELECT 1 FROM inventory_rules r JOIN products p ON p.id=r.product_id WHERE p.catalog_product_id=$1 AND r.active",
              [catalogGroup.id],
            )
          ).rowCount
        )
          fail(
            409,
            "Este producto tiene rendimiento de materia prima; revisa su configuración",
          );
        if (b.unit !== "kg") fail(400, "Registra la compra en kilogramos");
      }
      let catalogProduct: any = null;
      if (b.productId) {
        if (!/^[0-9a-f-]{36}$/i.test(b.productId))
          fail(400, "Producto inválido");
        catalogProduct = (
          await c.query(
            "SELECT id,unit,allows_fraction FROM products WHERE id=$1 AND active FOR UPDATE",
            [b.productId],
          )
        ).rows[0];
        if (!catalogProduct) fail(404, "Producto no disponible");
        if (
          (
            await c.query(
              "SELECT 1 FROM inventory_rules WHERE product_id=$1 AND active UNION ALL SELECT 1 FROM inventory_lots WHERE stock_unit='kg' AND remaining_kg>0 AND yields @> jsonb_build_array(jsonb_build_object('product_id',$1::text))",
              [b.productId],
            )
          ).rowCount
        )
          fail(
            409,
            "Esta presentación consume piña entera; registra su materia prima",
          );
      }
      if (
        !["purchase", "consumption", "waste", "adjustment"].includes(b.kind) ||
        b.unit !== (catalogProduct?.unit || "kg")
      )
        fail(400, "Movimiento o unidad inválidos");
      const qty = Number(b.quantity),
        factor = 1,
        unit = catalogGroup
          ? catalogGroup.raw
            ? "kg"
            : "catalog:" + catalogGroup.id
          : catalogProduct
            ? "product:" + catalogProduct.id
            : "kg";
      if (
        !Number.isFinite(qty) ||
        qty < 0 ||
        qty > 1e9 ||
        (b.kind !== "adjustment" && qty === 0) ||
        Math.abs(qty * 1000 - Math.round(qty * 1000)) > 0.00001 ||
        (catalogProduct &&
          !catalogProduct.allows_fraction &&
          !Number.isInteger(qty))
      )
        fail(400, "Cantidad inválida: hasta 3 decimales; unidades enteras");
      const today = await businessDate(c),
        date = b.date || today;
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        date > today ||
        new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date
      )
        fail(400, "Usa una fecha válida de hoy o anterior");
      const notes =
        b.notes === undefined || b.notes === "" ? "" : text(b.notes, 1000);
      const maturity = b.maturity || "en_punto";
      if (!["en_punto", "verde", "madura"].includes(maturity))
        fail(400, "Madurez inválida");
      if (b.kind !== "purchase" && !notes.trim())
        fail(400, "Indica el motivo de la salida, merma o ajuste");
      let supplier = null,
        cost = null;
      if (b.kind === "purchase") {
        cost = cents(b.totalCost);
        if (!cost) fail(400, "Indica el valor total de la compra en COP");
        if (b.supplierId) {
          supplier = (
            await c.query("SELECT id FROM inventory_suppliers WHERE id=$1", [
              b.supplierId,
            ])
          ).rows[0]?.id;
        } else {
          const name = text(b.supplierName, 160)?.trim();
          if (name) {
            supplier = (
              await c.query(
                "INSERT INTO inventory_suppliers(id,name) VALUES($1,$2) ON CONFLICT(lower(name)) DO UPDATE SET name=inventory_suppliers.name RETURNING id",
                [randomUUID(), name],
              )
            ).rows[0].id;
          }
        }
        if (!supplier) fail(400, "Selecciona o escribe un proveedor");
      }
      await c.query(
        "INSERT INTO inventory_stock(unit,product_id,measurement_unit,catalog_product_id) VALUES($1,$2,$3,$4) ON CONFLICT(unit) DO NOTHING",
        [
          unit,
          catalogProduct?.id || null,
          catalogProduct?.unit || "kg",
          catalogGroup?.id || null,
        ],
      );
      if (catalogGroup?.raw)
        await c.query(
          "UPDATE inventory_stock SET catalog_product_id=COALESCE(catalog_product_id,$1) WHERE unit='kg'",
          [catalogGroup.id],
        );
      if (
        catalogProduct &&
        (
          await c.query(
            "SELECT measurement_unit FROM inventory_stock WHERE unit=$1",
            [unit],
          )
        ).rows[0].measurement_unit !== catalogProduct.unit
      )
        fail(
          409,
          "La unidad de esta presentación cambió; conserva la unidad del inventario o crea una nueva presentación",
        );
      const current = Number(
        (
          await c.query(
            "SELECT quantity FROM inventory_stock WHERE unit=$1 FOR UPDATE",
            [unit],
          )
        ).rows[0].quantity,
      );
      const normalized = Math.round(qty * factor * 1000) / 1000;
      if (qty > 0 && normalized === 0)
        fail(400, "La cantidad es menor que la precisión admitida");
      const delta =
        b.kind === "adjustment"
          ? normalized - current
          : ["consumption", "waste"].includes(b.kind)
            ? -normalized
            : normalized;
      const next = Math.round((current + delta) * 1000) / 1000;
      if (delta === 0) fail(400, "El conteo coincide con el saldo actual");
      if (next < 0) fail(409, "La salida supera las existencias disponibles");
      const id = randomUUID();
      await c.query("UPDATE inventory_stock SET quantity=$2 WHERE unit=$1", [
        unit,
        next,
      ]);
      await c.query(
        "INSERT INTO inventory_movements(id,kind,unit,quantity,purchase_unit,original_quantity,total_cost,supplier_id,occurred_on,notes,actor_id,balance_after) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
        [
          id,
          b.kind,
          unit,
          delta,
          b.unit,
          qty,
          cost,
          supplier,
          date,
          notes,
          user.id,
          next,
        ],
      );
      if (delta > 0) {
        let yields = (
          await c.query(
            "SELECT r.product_id,r.raw_kg,r.output_quantity FROM inventory_rules r JOIN products p ON p.id=r.product_id WHERE r.maturity=$1 AND r.active AND $2::boolean=false AND ($3::uuid IS NULL OR p.catalog_product_id=$3)",
            [
              maturity,
              !!catalogProduct || !!(catalogGroup && !catalogGroup.has_loss),
              catalogGroup?.id || null,
            ],
          )
        ).rows;
        if (!catalogGroup && !catalogProduct && b.yields !== undefined) {
          if (
            !Array.isArray(b.yields) ||
            b.yields.length > 500 ||
            new Set(b.yields.map((r) => r.productId)).size !== b.yields.length
          )
            fail(400, "Rendimientos inválidos");
          yields = [];
          for (const r of b.yields) {
            const product = (
              await c.query(
                "SELECT id FROM products WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM inventory_stock WHERE product_id=$1)",
                [r.productId],
              )
            ).rows[0];
            if (
              !product ||
              !Number.isFinite(Number(r.rawQuantity)) ||
              Number(r.rawQuantity) <= 0 ||
              Number(r.rawQuantity) > 1e9 ||
              !Number.isFinite(Number(r.outputQuantity)) ||
              Number(r.outputQuantity) <= 0 ||
              Number(r.outputQuantity) > 1e9
            )
              fail(400, "Rendimiento inválido");
            yields.push({
              product_id: product.id,
              raw_kg: Number(r.rawQuantity),
              output_quantity: Number(r.outputQuantity),
            });
          }
        }
        await c.query(
          "INSERT INTO inventory_lots(id,remaining_kg,maturity,received_on,yields,stock_unit) VALUES($1,$2,$3,$4,$5,$6)",
          [id, delta, maturity, date, JSON.stringify(yields), unit],
        );
      } else await removeLotStock(c, -delta, unit);
      await c.query("UPDATE inventory_movements SET maturity=$2 WHERE id=$1", [
        id,
        maturity,
      ]);
      const response = { id, unit, balance: next };
      await c.query("INSERT INTO idempotency VALUES($1,$2,$3,$4)", [
        user.id,
        key,
        hash,
        response,
      ]);
      return response;
    });
    await broadcast();
    return result;
  }
}
