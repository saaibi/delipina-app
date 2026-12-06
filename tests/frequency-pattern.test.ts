import test from "node:test";
import assert from "node:assert/strict";
import {
  cartSignature,
  detectFrequency,
  proposedNextDay,
  colombianDay,
} from "../shared/frequency-pattern.js";
test("Frecuencia exige cuatro fechas consistentes y que el pedido continúe el patrón", () => {
  const weekly = detectFrequency(
    ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"],
    "2026-11-30",
  );
  assert.equal(weekly?.frequency, "weekly");
  assert.deepEqual(weekly?.weekdays, [1]);
  assert.equal(weekly?.evidenceCount, 4);
  assert.equal(
    detectFrequency(["2026-11-02", "2026-11-09", "2026-11-16"], "2026-11-23"),
    null,
  );
  assert.equal(
    detectFrequency(
      ["2026-11-02", "2026-11-09", "2026-11-17", "2026-11-23"],
      "2026-11-30",
    ),
    null,
  );
  assert.equal(
    detectFrequency(
      ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"],
      "2026-12-01",
    ),
    null,
  );
  assert.equal(
    detectFrequency(
      ["2026-11-01", "2026-11-03", "2026-11-05", "2026-11-07"],
      "2026-11-09",
    )?.intervalDays,
    2,
  );
  assert.equal(
    detectFrequency(
      ["2026-11-02", "2026-11-02", "2026-11-09", "2026-11-16"],
      "2026-11-23",
    ),
    null,
  );
});
test("Carrito ignora precios y orden, mantiene cantidades y programa después del pedido", () => {
  assert.equal(
    cartSignature([
      { productId: "a", quantity: 1 },
      { productId: "b", quantity: 2 },
    ]),
    cartSignature([
      { product_id: "b", quantity: "2.000" },
      { product_id: "a", quantity: "1" },
    ]),
  );
  assert.notEqual(
    cartSignature([{ productId: "a", quantity: 1 }]),
    cartSignature([{ productId: "a", quantity: 2 }]),
  );
  assert.equal(
    proposedNextDay(
      "2026-11-30",
      { frequency: "weekly", intervalDays: 7, weekdays: [1] },
      "2026-11-30",
    ),
    "2026-12-07",
  );
  assert.equal(
    proposedNextDay(
      "2026-11-01",
      { frequency: "days", intervalDays: 2, weekdays: [] },
      "2026-11-08",
    ),
    "2026-11-09",
  );
  assert.equal(colombianDay("2026-12-01T02:00:00Z"), "2026-11-30");
});
