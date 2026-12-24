import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validMapMessage,
  mapPoint,
  allowedMapParent,
  mapsChannel,
} from "../shared/maps-bridge";
test("Puente Maps: correlación y orígenes acotados, sin coordenadas inválidas", () => {
  const id = "frame";
  assert.equal(
    validMapMessage({ channel: mapsChannel, id, type: "point" }, id),
    true,
  );
  assert.equal(
    validMapMessage({ channel: mapsChannel, id: "otro", type: "point" }, id),
    false,
  );
  assert.equal(
    validMapMessage({ channel: mapsChannel, id, type: "execute" }, id),
    false,
  );
  assert.equal(allowedMapParent("https://otro.example"), false);
  assert.equal(allowedMapParent("capacitor://localhost"), true);
  assert.deepEqual(
    mapPoint({
      lat: 7.1,
      lng: -73.1,
      placeId: "place",
      source: "injected",
      credential: "secret",
    }),
    { lat: 7.1, lng: -73.1, placeId: "place", source: "google" },
  );
  for (const value of [
    { lat: Infinity, lng: 0 },
    { lat: 91, lng: 0 },
    { lat: 0, lng: 181 },
    { lat: "7", lng: -73 },
    null,
  ])
    assert.equal(mapPoint(value), null);
});
