import test from "node:test";
import assert from "node:assert/strict";
import { guideSteps } from "../client/guide.tsx";
const ids = (user, settings = {}) =>
  guideSteps(user, settings).map((s) => s.view);
test("Guía solo recorre módulos del rol y habilitados", () => {
  assert.deepEqual(ids({ role: "client" }), [
    "orders",
    "recurrences",
    "payments",
    "settings",
  ]);
  assert.deepEqual(ids({ role: "client_member", canViewPortfolio: false }), [
    "orders",
    "recurrences",
    "settings",
  ]);
  assert.deepEqual(ids({ role: "courier" }), [
    "deliveries",
    "payments",
    "settings",
  ]);
  assert.deepEqual(ids({ role: "preparation" }), ["plant", "settings"]);
  assert.deepEqual(ids({ role: "custom", permissions: ["plant", "catalog"] }), [
    "plant",
    "catalog",
    "settings",
  ]);
  assert.deepEqual(ids({ role: "custom", permissions: [] }), ["settings"]);
  assert.deepEqual(
    ids(
      { role: "admin" },
      {
        enabledModules: {
          orders: false,
          portfolio: false,
          plant: false,
          analytics: false,
          catalog: false,
          inventory: false,
        },
      },
    ),
    ["settings"],
  );
  assert.ok(
    ids({ role: "admin" }, { enabledModules: { inventory: true } }).includes(
      "inventory",
    ),
  );
  assert.ok(
    !ids(
      { role: "client" },
      { enabledModules: { recurrences: false } },
    ).includes("recurrences"),
  );
  assert.deepEqual(ids(null), []);
});
test("Cada paso tiene título e instrucciones para el perfil", () => {
  for (const role of ["admin", "client", "courier", "preparation", "custom"]) {
    for (const step of guideSteps(
      { role, permissions: ["audit", "inventory"] },
      { enabledModules: { inventory: true } },
    )) {
      assert.equal(typeof step.title, "string");
      assert.ok(step.description.length > 40);
    }
  }
});
