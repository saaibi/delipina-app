import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { sortRows, nodeValue, SortHeader } from "../client/table-sort.tsx";

test("Tablas locales: orden global antes de paginar, importes COP, acentos y empates estables", () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({
    id: i,
    amount: (25 - i) * 1000,
  }));
  const sorted = sortRows(
    rows,
    { sortBy: "amount", sortDirection: "asc" },
    (r, k) => r[k],
  );
  assert.deepEqual(
    sorted.slice(0, 10).map((r) => r.id),
    [24, 23, 22, 21, 20, 19, 18, 17, 16, 15],
  );
  assert.equal(rows[0].id, 0);
  const money = [
    { v: "$ 1.320.000" },
    { v: "$ 90.000" },
    { v: "$ 6.000" },
    { v: "—" },
  ];
  assert.deepEqual(
    sortRows(money, { sortBy: "v", sortDirection: "asc" }, (r) => r.v).map(
      (r) => r.v,
    ),
    ["$ 6.000", "$ 90.000", "$ 1.320.000", "—"],
  );
  assert.deepEqual(
    sortRows(money, { sortBy: "v", sortDirection: "desc" }, (r) => r.v).map(
      (r) => r.v,
    ),
    ["$ 1.320.000", "$ 90.000", "$ 6.000", "—"],
  );
  const names = [
    { id: 1, v: "Piña" },
    { id: 2, v: "azúcar" },
    { id: 3, v: "Azucar" },
  ];
  assert.deepEqual(
    sortRows(names, { sortBy: "v", sortDirection: "asc" }, (r) => r.v).map(
      (r) => r.id,
    ),
    [2, 3, 1],
  );
  assert.equal(
    nodeValue(
      React.createElement("td", { "data-sort-value": 12.5 }, "12,5 kg"),
    ),
    12.5,
  );
});
test("Encabezados: dirección accesible y flecha activa, acciones no ordenables", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      "table",
      {},
      React.createElement(
        "thead",
        {},
        React.createElement(SortHeader, {
          labels: ["Valor", "Acciones"],
          keys: ["amount"],
          sort: { sortBy: "amount", sortDirection: "desc" },
          changeSort: () => {},
        }),
      ),
    ),
  );
  assert.match(html, /aria-sort="descending"/);
  assert.match(html, /orden descendente/);
  assert.match(html, /Mui-active/);
  assert.equal((html.match(/MuiTableSortLabel-root/g) || []).length > 0, true);
  assert.doesNotMatch(html, /Acciones:.*Ordenar/);
});
