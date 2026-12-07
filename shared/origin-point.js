const normalized = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
export function configuredOriginPoint(settings, now = Date.now()) {
  const p = settings?.originLocation;
  if (
    !p ||
    p.lat === null ||
    p.lng === null ||
    p.lat === "" ||
    p.lng === "" ||
    !Number.isFinite(Number(p.lat)) ||
    !Number.isFinite(Number(p.lng)) ||
    Math.abs(Number(p.lat)) > 90 ||
    Math.abs(Number(p.lng)) > 180
  )
    return null;
  if (
    p.expiresAt &&
    (!Number.isFinite(+new Date(p.expiresAt)) || +new Date(p.expiresAt) <= now)
  )
    return null;
  if (
    p.address &&
    settings?.origin &&
    normalized(p.address) !== normalized(settings.origin)
  )
    return null;
  if (
    p.city &&
    settings?.originCity &&
    normalized(p.city) !== normalized(settings.originCity)
  )
    return null;
  return { ...p, lat: Number(p.lat), lng: Number(p.lng) };
}
export function configuredOriginAddress(settings) {
  const address = settings?.origin?.trim() || "",
    city = settings?.originCity?.trim() || "";
  if (!address) return "";
  if (!city) return address;
  const pieces = [address];
  if (!normalized(address).includes(normalized(city))) pieces.push(city);
  if (!normalized(address).includes("colombia")) pieces.push("Colombia");
  return pieces.join(", ");
}
