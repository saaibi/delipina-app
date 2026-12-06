/** Normalize municipality labels without treating cities outside Santander as metro. */
export function metroCity(value: string): string | null {
  const parts = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(",")
    .map((p) => p.trim());
  if (
    parts.length > 1 &&
    parts[1] &&
    !["santander", "colombia"].includes(parts[1])
  )
    return null;
  return (
    {
      bucaramanga: "Bucaramanga",
      floridablanca: "Floridablanca",
      piedecuesta: "Piedecuesta",
      giron: "Girón",
    }[parts[0].replace(/\s/g, "")] || null
  );
}
export const metropolitanViewport = {
  south: 6.96,
  north: 7.18,
  west: -73.22,
  east: -73.0,
};
export function analysisMapRows(rows: any[], scope: string) {
  return rows
    .filter(
      (r) =>
        r.lat !== null &&
        r.lng !== null &&
        r.lat !== "" &&
        r.lng !== "" &&
        Number.isFinite(Number(r.lat)) &&
        Number.isFinite(Number(r.lng)) &&
        Math.abs(Number(r.lat)) <= 90 &&
        Math.abs(Number(r.lng)) <= 180,
    )
    .filter((r) =>
      scope === "metro"
        ? !!metroCity(r.city)
        : scope === "all" || r.city === scope,
    );
}
