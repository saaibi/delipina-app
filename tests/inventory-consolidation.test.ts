import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

test("Consolidar existencias históricas convierte solo pesos conocidos y conserva lotes y devoluciones", async () => {
  const db = new PGlite();
  await db.waitReady;
  try {
    await db.exec(`CREATE TABLE catalog_products(id uuid PRIMARY KEY,name text);CREATE TABLE products(id uuid PRIMARY KEY,catalog_product_id uuid REFERENCES catalog_products(id));
 CREATE TABLE inventory_stock(unit text PRIMARY KEY,product_id uuid UNIQUE REFERENCES products(id),measurement_unit text,quantity numeric(18,3),CONSTRAINT inventory_stock_identity CHECK(unit='kg' OR product_id IS NOT NULL));
 CREATE TABLE inventory_lots(id uuid PRIMARY KEY,stock_unit text REFERENCES inventory_stock(unit),remaining_kg numeric(18,3));
 CREATE TABLE inventory_product_effects(order_id uuid,product_id uuid,quantity numeric(18,3),details jsonb);`);
    const sugar = randomUUID(),
      pineapple = randomUUID(),
      kg = randomUUID(),
      lb = randomUUID(),
      box = randomUUID(),
      lot1 = randomUUID(),
      lot2 = randomUUID(),
      order = randomUUID();
    await db.query(
      "INSERT INTO catalog_products VALUES($1,'Azúcar'),($2,'Piña')",
      [sugar, pineapple],
    );
    await db.query("INSERT INTO products VALUES($1,$4),($2,$4),($3,$4)", [
      kg,
      lb,
      box,
      sugar,
    ]);
    await db.query(
      "INSERT INTO inventory_stock VALUES('kg',NULL,'kg',10),($1,$2,'kg',4),($3,$4,'lb',10),($5,$6,'Caja',2)",
      ["product:" + kg, kg, "product:" + lb, lb, "product:" + box, box],
    );
    await db.query("INSERT INTO inventory_lots VALUES($1,$2,4),($3,$4,10)", [
      lot1,
      "product:" + kg,
      lot2,
      "product:" + lb,
    ]);
    await db.query("INSERT INTO inventory_product_effects VALUES($1,$2,2,$3)", [
      order,
      lb,
      JSON.stringify([{ lotId: lot2, quantity: 2 }]),
    ]);
    await db.exec(
      await readFile(new URL("../migrations/031.sql", import.meta.url), "utf8"),
    );
    const group = (
      await db.query<any>(
        "SELECT * FROM inventory_stock WHERE catalog_product_id=$1",
        [sugar],
      )
    ).rows;
    assert.equal(group.length, 1);
    assert.equal(Number(group[0].quantity), 9);
    assert.equal(
      Number(
        (
          await db.query<any>(
            "SELECT remaining_kg FROM inventory_lots WHERE id=$1",
            [lot2],
          )
        ).rows[0].remaining_kg,
      ),
      5,
    );
    const effect = (
      await db.query<any>("SELECT * FROM inventory_product_effects")
    ).rows[0];
    assert.equal(Number(effect.quantity), 1);
    assert.equal(effect.details[0].quantity, 1);
    assert.equal(effect.stock_unit, "catalog:" + sugar);
    assert.equal(
      Number(
        (
          await db.query<any>(
            "SELECT quantity FROM inventory_stock WHERE product_id=$1",
            [box],
          )
        ).rows[0].quantity,
      ),
      2,
    );
    assert.equal(
      (
        await db.query<any>(
          "SELECT catalog_product_id FROM inventory_stock WHERE unit='kg'",
        )
      ).rows[0].catalog_product_id,
      pineapple,
    );
    assert.equal(
      Number(
        (
          await db.query<any>(
            "SELECT quantity FROM inventory_stock WHERE product_id=$1",
            [lb],
          )
        ).rows[0].quantity,
      ),
      0,
    );
  } finally {
    await db.close();
  }
});
