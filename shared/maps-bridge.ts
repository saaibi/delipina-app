export const mapsChannel = "delipina-maps-v1";
export const mapsHost = "https://delipina-app-z9br.onrender.com";
export function validMapMessage(data: any, id: string) {
  return (
    !!data &&
    data.channel === mapsChannel &&
    data.id === id &&
    ["ready", "update", "point", "height", "error"].includes(data.type)
  );
}
export function mapPoint(data: any) {
  if (
    !data ||
    typeof data.lat !== "number" ||
    typeof data.lng !== "number" ||
    !Number.isFinite(data.lat) ||
    !Number.isFinite(data.lng) ||
    Math.abs(data.lat) > 90 ||
    Math.abs(data.lng) > 180
  )
    return null;
  return {
    lat: data.lat,
    lng: data.lng,
    source: "google",
    ...(typeof data.placeId === "string" && data.placeId.length < 500
      ? { placeId: data.placeId }
      : {}),
  };
}
export function allowedMapParent(origin: string) {
  // WKWebView custom schemes may serialize as an opaque origin. The entry also
  // requires the actual parent window and a random per-frame correlation ID.
  return [
    "capacitor://localhost",
    "https://localhost",
    "http://localhost",
    "null",
    mapsHost,
  ].includes(origin);
}
