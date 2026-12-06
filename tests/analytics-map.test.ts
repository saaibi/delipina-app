import test from "node:test";
import assert from "node:assert/strict";
import {
  metroCity,
  analysisMapRows,
  metropolitanViewport,
} from "../shared/analytics-map.js";
test("Vista metropolitana reconoce los cuatro municipios de Santander y permite otras ciudades", () => {
  const rows = [
    { city: "Bucaramanga", lat: 7.12, lng: -73.12 },
    { city: "Florida Blanca", lat: "7.06", lng: "-73.08" },
    { city: "Piedecuesta", lat: 6.99, lng: -73.05 },
    { city: "Girón, Santander", lat: 7.07, lng: -73.17 },
    { city: "Bogotá", lat: 4.7, lng: -74.1 },
    { city: "Girón, Azuay", lat: -3.16, lng: -79.15 },
  ];
  assert.equal(metroCity("GIRÓN, Santander, Colombia"), "Girón");
  assert.equal(metroCity("Girón, Azuay"), null);
  assert.equal(analysisMapRows(rows, "metro").length, 4);
  assert.equal(analysisMapRows(rows, "all").length, 6);
  assert.equal(analysisMapRows(rows, "Bogotá").length, 1);
  for (const p of analysisMapRows(rows, "metro")) {
    assert.ok(
      Number(p.lat) >= metropolitanViewport.south &&
        Number(p.lat) <= metropolitanViewport.north,
    );
    assert.ok(
      Number(p.lng) >= metropolitanViewport.west &&
        Number(p.lng) <= metropolitanViewport.east,
    );
  }
  assert.equal(
    analysisMapRows(
      [
        { city: "Girón", lat: null, lng: -73 },
        { city: "Girón", lat: 91, lng: 1 },
        { city: "Girón", lat: "", lng: 1 },
        { city: "Girón", lat: "error", lng: 1 },
      ],
      "metro",
    ).length,
    0,
  );
  assert.equal(analysisMapRows([], "metro").length, 0);
});
